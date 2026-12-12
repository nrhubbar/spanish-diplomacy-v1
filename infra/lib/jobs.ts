import { Duration, Stack } from "aws-cdk-lib";
import type * as dynamodb from "aws-cdk-lib/aws-dynamodb";
import * as iam from "aws-cdk-lib/aws-iam";
import type * as lambda from "aws-cdk-lib/aws-lambda";
import * as pipes from "aws-cdk-lib/aws-pipes";
import * as sqs from "aws-cdk-lib/aws-sqs";
import * as sfn from "aws-cdk-lib/aws-stepfunctions";
import * as tasks from "aws-cdk-lib/aws-stepfunctions-tasks";
import { Construct } from "constructs";
import type { StageConfig } from "./config.ts";
import { bundled, gameLambda } from "./game-lambda.ts";
import { grantVapid, type VapidConfig } from "./turn-stack.ts";
import type { SocketApi } from "./socket-stack.ts";

/**
 * Which stream records start a job: a new item whose sort key starts with `JOB#` (`JOB#setup`,
 * `JOB#resolve#<turn>`). The APIs write these; updates and removals of them start nothing.
 */
export const jobFilter = {
  dynamodb: { NewImage: { SK: { S: [{ prefix: "JOB#" }] } } },
  eventName: ["INSERT"]
} as const;

/**
 * What the pipe hands the state machine: the job item's new image, whole. The state machine reads `kind`,
 * `gameId` and (for a resolve) `turnNumber` from it, so a missing attribute or DynamoDB's string-typed
 * numbers never depend on how the pipe renders a path.
 */
export const jobInputTemplate = '{"image": <$.dynamodb.NewImage>}';

/** The worker's retries before a job counts as failed: 3 attempts after the first, 5 s, then 10 s, then 20 s. */
export const jobRetry = { backoffRate: 2, interval: Duration.seconds(5), maxAttempts: 3 } as const;

/**
 * Lambda's own refusals (throttles, service errors) say nothing about the game, so they get more tries
 * of their own first (2 s, doubling, 6 times) and never use up the job's retries.
 */
export const lambdaServiceErrors = [
  "Lambda.TooManyRequestsException",
  "Lambda.ServiceException",
  "Lambda.AWSLambdaException",
  "Lambda.SdkClientException"
];
export const lambdaRetry = { backoffRate: 2, interval: Duration.seconds(2), maxAttempts: 6 } as const;

/** The fail event's error for a job item the state machine could not read. */
export const unreadableJob = "The job item could not be read.";

export interface JobsProps {
  readonly stage: StageConfig;
  readonly table: dynamodb.ITable;
  readonly socket: SocketApi;
  readonly vapid: VapidConfig;
}

/**
 * The asynchronous path (A1): API -> table -> stream -> EventBridge Pipe -> Step Functions -> worker Lambda.
 * The APIs only write a job item; nothing here is reachable from them.
 * - The pipe reads the table's stream, keeps new `JOB#` items, and starts one standard execution per item
 *   (fire and forget). A record the pipe cannot deliver lands in `deadLetters`.
 * - The state machine turns the item into `{ kind, gameId, turnNumber? }`, invokes the worker with it
 *   (retried with backoff), and on final failure invokes the worker once more with
 *   `{ kind: "fail", gameId, turnNumber?, error }` (which marks the game stuck), then fails. `error` is
 *   the last try's Cause (for a Lambda error, its JSON), or the error's name when there is no Cause.
 * - The worker has what the turn function has: the table, random bytes, the socket and web push.
 * Names start with the stack prefix, so dev's are covered by the dev policies (`SpanishDiplomacyDev*`).
 */
export class Jobs extends Construct {
  readonly deadLetters: sqs.Queue;
  readonly pipe: pipes.CfnPipe;
  readonly stateMachine: sfn.StateMachine;
  readonly worker: lambda.Function;

  constructor(scope: Construct, id: string, props: JobsProps) {
    super(scope, id);
    const { stage, table, socket, vapid } = props;
    const name = `${stage.stackPrefix}-Jobs`;

    this.worker = gameLambda(this, "Worker", {
      code: bundled("worker.ts"),
      description: "Runs game jobs: sets up new games and resolves turns",
      environment: { STAGE: stage.name, TABLE_NAME: table.tableName },
      logLevel: stage.logLevel,
      logsId: "WorkerLogs",
      // The turn function's size: 1805 turns cost 2 to 4 s on ARM.
      memorySize: 1024,
      // Step Functions retries; Lambda's own async retries do not apply to a synchronous invoke.
      timeout: Duration.minutes(2)
    });
    this.worker.addToRolePolicy(
      new iam.PolicyStatement({
        actions: [
          "dynamodb:GetItem",
          "dynamodb:Query",
          "dynamodb:PutItem",
          "dynamodb:UpdateItem",
          "dynamodb:DeleteItem",
          "dynamodb:ConditionCheckItem"
        ],
        resources: [table.tableArn, `${table.tableArn}/index/*`]
      })
    );
    // GenerateRandom is not tied to a key: it has no resource to name.
    this.worker.addToRolePolicy(new iam.PolicyStatement({ actions: ["kms:GenerateRandom"], resources: ["*"] }));
    grantVapid(this.worker, vapid);
    socket.grantPush(this.worker);
    this.worker.addEnvironment("SOCKET_ENDPOINT", socket.pushEndpoint);

    this.stateMachine = new sfn.StateMachine(this, "StateMachine", {
      comment: "Runs one game job: setup or resolve, retried, and marks the game stuck if it still fails",
      definitionBody: sfn.DefinitionBody.fromChainable(this.definition()),
      stateMachineName: name,
      stateMachineType: sfn.StateMachineType.STANDARD,
      // Far above the worker's worst case (four attempts of two minutes and the backoff between them).
      timeout: Duration.minutes(30)
    });

    this.deadLetters = new sqs.Queue(this, "DeadLetters", { enforceSSL: true, retentionPeriod: Duration.days(14) });
    this.pipe = this.jobPipe(name, table);
  }

  /**
   * Unwrap (a pipe may hand over a batch of one) -> read the job by kind -> Work, retried -> on failure,
   * RecordFailure -> Failed. Reading the job cannot raise: every path is checked with IsPresent before
   * it is used (a Choice comparison or a Pass on a missing path would fail the execution outside the
   * Catch). A job that names its game but cannot be read goes to RecordFailure too; only one that names
   * no game fails at once (UnknownJob), with nothing to mark.
   */
  private definition(): sfn.IChainable {
    const work = new tasks.LambdaInvoke(this, "Work", {
      lambdaFunction: this.worker,
      payload: sfn.TaskInput.fromJsonPathAt("$"),
      resultPath: sfn.JsonPath.DISCARD,
      // The one retry policy is below: without this CDK adds a second one for Lambda's service errors.
      retryOnServiceExceptions: false
    });
    work.addRetry({ errors: lambdaServiceErrors, ...lambdaRetry });
    work.addRetry({ errors: [sfn.Errors.ALL], ...jobRetry });
    const recordFailure = new tasks.LambdaInvoke(this, "RecordFailure", {
      lambdaFunction: this.worker,
      payload: sfn.TaskInput.fromJsonPathAt("$"),
      resultPath: sfn.JsonPath.DISCARD,
      retryOnServiceExceptions: false
    });
    recordFailure.addRetry({ errors: lambdaServiceErrors, ...lambdaRetry });
    recordFailure.addRetry({ errors: [sfn.Errors.ALL], backoffRate: 2, interval: Duration.seconds(5), maxAttempts: 2 });
    recordFailure.next(new sfn.Fail(this, "Failed", { error: "JobFailed" }));
    // The fail event names the job that failed (a resolve's carries its turn) and says why, as text.
    const failSetup = new sfn.Pass(this, "FailSetup", {
      parameters: { "error.$": "$.failure.text", "gameId.$": "$.gameId", kind: "fail" }
    }).next(recordFailure);
    const failResolve = new sfn.Pass(this, "FailResolve", {
      parameters: { "error.$": "$.failure.text", "gameId.$": "$.gameId", kind: "fail", "turnNumber.$": "$.turnNumber" }
    }).next(recordFailure);
    const failByKind = new sfn.Choice(this, "FailByKind")
      .when(sfn.Condition.stringEquals("$.kind", "resolve"), failResolve)
      .otherwise(failSetup);
    const text = (id: string, path: string): sfn.Pass =>
      new sfn.Pass(this, id, { parameters: { "text.$": path }, resultPath: "$.failure" });
    const why = new sfn.Choice(this, "FailureText")
      .when(sfn.Condition.isPresent("$.error.Cause"), text("CauseText", "$.error.Cause").next(failByKind))
      .otherwise(text("ErrorText", "$.error.Error").next(failByKind));
    // The Catch keeps the job beside the error ({ kind, gameId, turnNumber?, error: { Error, Cause } }).
    work.addCatch(why, { errors: [sfn.Errors.ALL], resultPath: "$.error" });

    const setup = new sfn.Pass(this, "SetupJob", {
      parameters: { "gameId.$": "$.image.gameId.S", kind: "setup" }
    });
    const resolve = new sfn.Pass(this, "ResolveJob", {
      parameters: {
        "gameId.$": "$.image.gameId.S",
        kind: "resolve",
        "turnNumber.$": "States.StringToJson($.image.turnNumber.N)"
      }
    });
    const unreadable = new sfn.Pass(this, "UnreadableJob", {
      parameters: { error: unreadableJob, "gameId.$": "$.image.gameId.S", kind: "fail" }
    }).next(recordFailure);
    const kind = "$.image.kind.S";
    const hasTurn = new sfn.Choice(this, "HasTurn")
      .when(sfn.Condition.isPresent("$.image.turnNumber.N"), resolve.next(work))
      .otherwise(unreadable);
    const byKind = new sfn.Choice(this, "ByKind")
      .when(sfn.Condition.stringEquals(kind, "setup"), setup.next(work))
      .when(sfn.Condition.stringEquals(kind, "resolve"), hasTurn)
      .otherwise(unreadable);
    const hasKind = new sfn.Choice(this, "HasKind").when(sfn.Condition.isPresent(kind), byKind).otherwise(unreadable);
    const hasGame = new sfn.Choice(this, "HasGame")
      .when(sfn.Condition.isPresent("$.image.gameId.S"), hasKind)
      .otherwise(new sfn.Fail(this, "UnknownJob", { error: "UnknownJob" }));
    const first = new sfn.Pass(this, "First", { inputPath: "$[0]" });
    return new sfn.Choice(this, "Unwrap").when(sfn.Condition.isPresent("$[0]"), first.next(hasGame)).otherwise(hasGame);
  }

  /** The table's stream to the state machine, one record per execution, failures to the dead-letter queue. */
  private jobPipe(name: string, table: dynamodb.ITable): pipes.CfnPipe {
    const streamArn = table.tableStreamArn;
    if (streamArn === undefined) throw new Error("The job pipe needs the table's stream");
    const role = new iam.Role(this, "PipeRole", {
      assumedBy: new iam.ServicePrincipal("pipes.amazonaws.com", {
        conditions: { StringEquals: { "aws:SourceAccount": Stack.of(this).account } }
      }),
      description: "The job pipe: reads the game table's stream and starts job executions"
    });
    role.addToPolicy(
      new iam.PolicyStatement({
        actions: ["dynamodb:DescribeStream", "dynamodb:GetRecords", "dynamodb:GetShardIterator"],
        resources: [streamArn]
      })
    );
    role.addToPolicy(new iam.PolicyStatement({ actions: ["dynamodb:ListStreams"], resources: ["*"] }));
    // SendMessage only (grantSendMessages adds two reads the dev boundary does not allow).
    role.addToPolicy(new iam.PolicyStatement({ actions: ["sqs:SendMessage"], resources: [this.deadLetters.queueArn] }));
    this.stateMachine.grantStartExecution(role);
    const pipe = new pipes.CfnPipe(this, "Pipe", {
      description: "New job items in the game table start a job execution",
      name,
      roleArn: role.roleArn,
      source: streamArn,
      sourceParameters: {
        dynamoDbStreamParameters: {
          batchSize: 1,
          deadLetterConfig: { arn: this.deadLetters.queueArn },
          maximumRetryAttempts: 5,
          startingPosition: "LATEST"
        },
        filterCriteria: { filters: [{ pattern: JSON.stringify(jobFilter) }] }
      },
      target: this.stateMachine.stateMachineArn,
      targetParameters: {
        inputTemplate: jobInputTemplate,
        stepFunctionStateMachineParameters: { invocationType: "FIRE_AND_FORGET" }
      }
    });
    // The pipe validates its role's access when it is created.
    pipe.node.addDependency(role);
    return pipe;
  }
}
