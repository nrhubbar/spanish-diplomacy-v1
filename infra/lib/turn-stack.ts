import { ArnFormat, CfnOutput, Duration, Stack, type StackProps } from "aws-cdk-lib";
import * as events from "aws-cdk-lib/aws-events";
import * as targets from "aws-cdk-lib/aws-events-targets";
import * as iam from "aws-cdk-lib/aws-iam";
import * as lambda from "aws-cdk-lib/aws-lambda";
import * as destinations from "aws-cdk-lib/aws-lambda-destinations";
import * as sqs from "aws-cdk-lib/aws-sqs";
import { Construct } from "constructs";
import type { LogLevel } from "./config.ts";
import { bundled, gameLambda } from "./game-lambda.ts";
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
  fn.addToRolePolicy(
    new iam.PolicyStatement({
      actions: ["secretsmanager:GetSecretValue"],
      resources: [
        Stack.of(fn).formatArn({
          arnFormat: ArnFormat.COLON_RESOURCE_NAME,
          resource: "secret",
          resourceName: `${vapid.secretName}-??????`,
          service: "secretsmanager"
        })
      ]
    })
  );
}

/** The game table, by name and ARN: the game API stack owns it and passes both. */
export interface TurnServiceProps {
  /** The Lambda's `LOG_LEVEL`. Default `info`. */
  readonly logLevel?: LogLevel;
  /** "dev" or "prod"; goes to the Lambda's log lines. */
  readonly stage: string;
  readonly tableArn: string;
  readonly tableName: string;
  /**
   * Web push: the Secrets Manager secret holding the VAPID private key, and the
   * `sub` claim (the site's address). Without it the Lambda sends no notifications and gets no
   * permission to read any secret.
   */
  readonly vapid?: VapidConfig;
  /** Where a resolved turn is announced: the Lambda may push to its connections. Absent, nothing is pushed. */
  readonly socket?: SocketApi;
  /** How often the sweep looks for passed deadlines. Default one minute. */
  readonly sweepEvery?: Duration;
}

/**
 * The turn service: one Lambda that resolves turns, woken every minute by an EventBridge rule
 * (the deadline sweep) and callable by direct invoke with `{ "gameId": "..." }`. A failed
 * invocation is retried twice by Lambda, then lands in `deadLetters`. Nothing here is reachable
 * from outside the account. The game API stack builds it on its table; the monitoring stack
 * alarms on `fn` (errors, a silent sweep) and `deadLetters` (messages visible).
 */
export class TurnService extends Construct {
  readonly deadLetters: sqs.Queue;
  readonly fn: lambda.Function;

  constructor(scope: Construct, id: string, props: TurnServiceProps) {
    super(scope, id);
    this.deadLetters = new sqs.Queue(this, "DeadLetters", { enforceSSL: true, retentionPeriod: Duration.days(14) });
    this.fn = gameLambda(this, "Function", {
      code: bundled("turn.ts"),
      description: "Resolves turns: when every seat has sent, and at deadlines (swept every minute)",
      environment: { STAGE: props.stage, TABLE_NAME: props.tableName },
      logLevel: props.logLevel ?? "info",
      logsId: "Logs",
      // 1805 turns cost 2 to 4 s on ARM; five computer turns per invocation (the default cap) fit well inside two minutes.
      memorySize: 1024,
      onFailure: new destinations.SqsDestination(this.deadLetters),
      retryAttempts: 2,
      timeout: Duration.minutes(2)
    });
    // What the store does in a turn: read the game and its turns, the due deadlines (the index),
    // and save or clear. No scans, no table management, no purge. The table's name must start
    // with SpanishDiplomacyDev in dev: the dev permissions boundary scopes data access by name.
    this.fn.addToRolePolicy(
      new iam.PolicyStatement({
        actions: [
          "dynamodb:GetItem",
          "dynamodb:Query",
          "dynamodb:PutItem",
          "dynamodb:UpdateItem",
          "dynamodb:DeleteItem",
          "dynamodb:ConditionCheckItem"
        ],
        resources: [props.tableArn, `${props.tableArn}/index/*`]
      })
    );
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
