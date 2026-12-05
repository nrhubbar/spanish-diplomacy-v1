import { ArnFormat, AssetHashType, CfnOutput, Duration, Stack, type StackProps } from "aws-cdk-lib";
import * as events from "aws-cdk-lib/aws-events";
import * as targets from "aws-cdk-lib/aws-events-targets";
import * as iam from "aws-cdk-lib/aws-iam";
import * as lambda from "aws-cdk-lib/aws-lambda";
import * as destinations from "aws-cdk-lib/aws-lambda-destinations";
import { LogGroup, RetentionDays } from "aws-cdk-lib/aws-logs";
import * as sqs from "aws-cdk-lib/aws-sqs";
import { buildSync } from "esbuild";
import { Construct } from "constructs";
import type { SocketApi } from "./socket-stack.ts";

/** Web push's signing key: the secret's name, and the `sub` claim (the site's address). */
export interface VapidConfig {
  readonly secretName: string;
  readonly subject: string;
}

/**
 * Lets a Lambda send push (the turn Lambda, and the game Lambda whose StopSeat can resolve a turn):
 * names the key's secret and reads exactly that one secret. Secrets Manager adds six characters to
 * a secret's name, so the pattern is `-??????`.
 */
export function grantVapid(fn: lambda.Function, vapid: VapidConfig): void {
  fn.addEnvironment("VAPID_SECRET_ID", vapid.secretName);
  fn.addEnvironment("VAPID_SUBJECT", vapid.subject);
  fn.addToRolePolicy(new iam.PolicyStatement({
    actions: ["secretsmanager:GetSecretValue"],
    resources: [Stack.of(fn).formatArn({ arnFormat: ArnFormat.COLON_RESOURCE_NAME, resource: "secret", resourceName: `${vapid.secretName}-??????`, service: "secretsmanager" })]
  }));
}

/** The game table, by name and ARN: the `api` card's stack owns it and passes both. */
export interface TurnServiceProps {
  /** "dev" or "prod"; goes to the Lambda's log lines. */
  readonly stage: string;
  readonly tableArn: string;
  readonly tableName: string;
  /**
   * Web push (the `notify` card): the Secrets Manager secret holding the VAPID private key, and the
   * `sub` claim (the site's address). Without it the Lambda sends no notifications and gets no
   * permission to read any secret.
   */
  readonly vapid?: VapidConfig;
  /** Where a resolved turn is announced: the Lambda may push to its connections. Absent, nothing is pushed. */
  readonly socket?: SocketApi;
  /** How often the sweep looks for passed deadlines. Default one minute. */
  readonly sweepEvery?: Duration;
}

const entry = new URL("../../src/server/lambda/turn.ts", import.meta.url).pathname;
const sourceDir = new URL("../../src/server/lambda", import.meta.url).pathname;

/**
 * The Lambda's code: `src/server/lambda/turn.ts` bundled with esbuild (infra's own dependency), the
 * AWS SDK left to the runtime. Bundled in this process, so no Docker and nothing in the game's own
 * dependencies; this is what NodejsFunction does, minus its search for esbuild in the game's
 * node_modules. The asset's hash is the bundle's, so an unrelated change redeploys nothing.
 */
/** Bundles the Lambda into `outDir`. Errors and warnings are printed and fail the build. */
export function bundleTurn(outDir: string): ReturnType<typeof buildSync> {
  return buildSync({ bundle: true, entryPoints: [entry], external: ["@aws-sdk/*"], format: "cjs", logLevel: "warning", metafile: true, minify: true, outfile: `${outDir}/index.js`, platform: "node", target: "node22" });
}

function turnCode(): lambda.Code {
  return lambda.Code.fromAsset(sourceDir, {
    assetHashType: AssetHashType.OUTPUT,
    bundling: {
      image: lambda.Runtime.NODEJS_22_X.bundlingImage,
      local: {
        tryBundle: (outputDir) => {
          bundleTurn(outputDir);
          return true;
        }
      }
    }
  });
}

/**
 * The turn service: one Lambda that resolves turns, woken every minute by an EventBridge rule
 * (the deadline sweep) and callable by direct invoke with `{ "gameId": "..." }` (the `api` stack
 * may grant itself `lambda:InvokeFunction` on `fn`). A failed invocation is retried twice by
 * Lambda, then lands in `deadLetters`. Nothing here is reachable from outside the account.
 *
 * Wiring in `api`'s stack (or `app.ts`), once the table exists:
 *   const turn = new TurnService(apiStack, "Turn", { stage, tableArn: table.tableArn, tableName: table.tableName });
 * `observe` points its alarms at `turn.fn` (Errors) and `turn.deadLetters` (messages visible).
 */
export class TurnService extends Construct {
  readonly deadLetters: sqs.Queue;
  readonly fn: lambda.Function;

  constructor(scope: Construct, id: string, props: TurnServiceProps) {
    super(scope, id);
    this.deadLetters = new sqs.Queue(this, "DeadLetters", { enforceSSL: true, retentionPeriod: Duration.days(14) });
    this.fn = new lambda.Function(this, "Function", {
      architecture: lambda.Architecture.ARM_64,
      code: turnCode(),
      description: "Resolves turns: when every seat has sent, and at deadlines (swept every minute)",
      environment: { STAGE: props.stage, TABLE_NAME: props.tableName },
      handler: "index.handler",
      logGroup: new LogGroup(this, "Logs", { retention: RetentionDays.ONE_MONTH }),
      // 1805 turns cost 2 to 4 s on ARM; five computer turns per invocation (the default cap) fit well inside two minutes.
      memorySize: 1024,
      onFailure: new destinations.SqsDestination(this.deadLetters),
      retryAttempts: 2,
      runtime: lambda.Runtime.NODEJS_22_X,
      timeout: Duration.minutes(2)
    });
    // What the store does in a turn: read the game and its turns, the due deadlines (the index),
    // and save or clear. No scans, no table management, no purge. The table's name must start
    // with SpanishDiplomacyDev in dev: the dev permissions boundary scopes data access by name.
    this.fn.addToRolePolicy(new iam.PolicyStatement({
      actions: ["dynamodb:GetItem", "dynamodb:Query", "dynamodb:PutItem", "dynamodb:UpdateItem", "dynamodb:DeleteItem", "dynamodb:ConditionCheckItem"],
      resources: [props.tableArn, `${props.tableArn}/index/*`]
    }));
    // GenerateRandom is not tied to a key: it has no resource to name.
    this.fn.addToRolePolicy(new iam.PolicyStatement({ actions: ["kms:GenerateRandom"], resources: ["*"] }));
    if (props.vapid !== undefined) grantVapid(this.fn, props.vapid);
    if (props.socket !== undefined) {
      props.socket.grantPush(this.fn);
      this.fn.addEnvironment("SOCKET_ENDPOINT", props.socket.pushEndpoint);
    }
    const sweep = new events.Rule(this, "Sweep", {
      description: "Wakes the turn service to resolve games whose deadline has passed",
      schedule: events.Schedule.rate(props.sweepEvery ?? Duration.minutes(1))
    });
    sweep.addTarget(new targets.LambdaFunction(this.fn, { retryAttempts: 2 }));
  }
}

export interface TurnStackProps extends StackProps, TurnServiceProps {}

/** The same service as a stack of its own, for a table that already exists. */
export class TurnStack extends Stack {
  readonly service: TurnService;

  constructor(scope: Construct, id: string, props: TurnStackProps) {
    super(scope, id, props);
    this.service = new TurnService(this, "Turn", props);
    new CfnOutput(this, "TurnFunctionName", { value: this.service.fn.functionName });
    new CfnOutput(this, "TurnDeadLettersUrl", { value: this.service.deadLetters.queueUrl });
  }
}
