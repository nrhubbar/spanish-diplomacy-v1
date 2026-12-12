import { CfnOutput, Duration, Stack, type StackProps } from "aws-cdk-lib";
import * as budgets from "aws-cdk-lib/aws-budgets";
import * as cloudwatch from "aws-cdk-lib/aws-cloudwatch";
import * as actions from "aws-cdk-lib/aws-cloudwatch-actions";
import * as cognito from "aws-cdk-lib/aws-cognito";
import * as dynamodb from "aws-cdk-lib/aws-dynamodb";
import * as iam from "aws-cdk-lib/aws-iam";
import * as logs from "aws-cdk-lib/aws-logs";
import * as rum from "aws-cdk-lib/aws-rum";
import type * as sns from "aws-cdk-lib/aws-sns";
import type { Construct } from "constructs";
import type { ActionLog } from "../../src/server/http/types.ts";
import type { LogLine } from "../../src/server/turn/resolve.ts";
import { siteDomain, type StageConfig } from "./config.ts";
import type { GameApiStack } from "./game-api-stack.ts";

/** Field names of the two log shapes, typed against the code that writes them: a rename there breaks the build here. */
export const gameFields = { action: "action", durationMs: "durationMs", outcome: "outcome" } as const satisfies Record<
  string,
  keyof ActionLog
>;
export const turnFields = { action: "action", durationMs: "durationMs", outcome: "outcome" } as const satisfies Record<
  string,
  keyof LogLine
>;

/** The turn service's outcomes that mean a game could not be resolved (everything else, "not-ready" included, is normal). */
export const stuckOutcomes = [
  "contention",
  "after-commit-failed",
  "too-large",
  "stuck"
] as const satisfies readonly LogLine["outcome"][];
/** The code the game Lambda logs when an action threw (`refuse("internal")`). */
export const internalOutcome = "internal";
export const turnAction = "ResolveTurn" satisfies LogLine["action"];

const eq = (field: string, value: string): string => `$.${field} = "${value}"`;
/** A JSON metric-filter pattern. Every line the game Lambda logs. */
export const gameRequestPattern = `{ $.${gameFields.action} = * && $.${gameFields.durationMs} = * }`;
/** An action that threw. */
export const gameErrorPattern = `{ ${eq(gameFields.outcome, internalOutcome)} }`;
/** A turn committed. */
export const turnResolvedPattern = `{ ${eq(turnFields.action, turnAction)} && ${eq(turnFields.outcome, "resolved")} }`;
/**
 * A game that could not be resolved: the service gave up on contention, a push after the commit
 * failed, or the invocation threw because games failed in the sweep (Lambda's own error record).
 */
export const stuckTurnPattern = `{ (${eq(turnFields.action, turnAction)} && (${stuckOutcomes.map((o) => eq(turnFields.outcome, o)).join(" || ")})) || $.errorMessage = "*game(s) failed*" }`;

/** What the store and the purge ask of DynamoDB. */
const tableOperations = [
  dynamodb.Operation.GET_ITEM,
  dynamodb.Operation.PUT_ITEM,
  dynamodb.Operation.UPDATE_ITEM,
  dynamodb.Operation.DELETE_ITEM,
  dynamodb.Operation.QUERY,
  dynamodb.Operation.BATCH_WRITE_ITEM,
  dynamodb.Operation.TRANSACT_WRITE_ITEMS
];

export const budgetLimitUsd = 50;
export const budgetThresholdsUsd = [25, 40, 50] as const;
/** Share of sessions RUM records. About 15 players: half is plenty of signal and keeps the event bill near nothing. */
export const rumSessionSampleRate = 0.5;

export interface MonitoringStackProps extends StackProps {
  readonly stage: StageConfig;
  /** The stage's alarm topic (AlertsStack): every alarm and its recoveries point here. */
  readonly topic: sns.ITopic;
  readonly api: GameApiStack;
}

/**
 * Alarms, dashboard and CloudWatch RUM for one stage. Every resource name starts with the stage's
 * stack prefix, so the dev boundary and execution policy (SpanishDiplomacyDev*) cover them.
 */
export class MonitoringStack extends Stack {
  readonly alarms: cloudwatch.Alarm[] = [];
  readonly dashboard: cloudwatch.Dashboard;
  readonly monitor: rum.CfnAppMonitor;

  constructor(scope: Construct, id: string, props: MonitoringStackProps) {
    super(scope, id, props);
    const { stage, topic, api } = props;
    const prefix = stage.stackPrefix;
    const five = Duration.minutes(5);
    const { game, purge, purgeFailures } = api;
    const turn = api.turn.fn;
    const httpStage = api.apiStage;
    const gameLogs = game.logGroup;
    const turnLogs = turn.logGroup;
    const { deadLetters: jobDeadLetters, stateMachine: jobs, worker } = api.jobs;
    const workerLogs = worker.logGroup;

    // Log-derived metrics: a handful per stage (each is a custom metric), none per action.
    const namespace = `${prefix}/Game`;
    const filter = (
      scopeId: string,
      group: logs.ILogGroup,
      pattern: string,
      metricName: string,
      metricValue = "1"
    ): cloudwatch.Metric => {
      new logs.MetricFilter(this, scopeId, {
        filterPattern: logs.FilterPattern.literal(pattern),
        logGroup: group,
        metricName,
        metricNamespace: namespace,
        metricValue
      });
      return new cloudwatch.Metric({ metricName, namespace, period: five, statistic: "Sum" });
    };
    const requests = filter("RequestsFilter", gameLogs, gameRequestPattern, "GameRequests");
    const gameErrors = filter("GameErrorsFilter", gameLogs, gameErrorPattern, "GameErrors");
    const resolved = filter("ResolvedFilter", turnLogs, turnResolvedPattern, "TurnsResolved");
    const resolveMs = filter(
      "ResolveMsFilter",
      turnLogs,
      turnResolvedPattern,
      "TurnResolveMs",
      `$.${turnFields.durationMs}`
    );
    const stuck = filter("StuckFilter", turnLogs, stuckTurnPattern, "StuckTurns");
    // Turns now resolve in the job worker too: its lines feed the same metrics.
    filter("WorkerResolvedFilter", workerLogs, turnResolvedPattern, "TurnsResolved");
    filter("WorkerResolveMsFilter", workerLogs, turnResolvedPattern, "TurnResolveMs", `$.${turnFields.durationMs}`);
    filter("WorkerStuckFilter", workerLogs, stuckTurnPattern, "StuckTurns");

    const alarm = (
      alarmId: string,
      description: string,
      metric: cloudwatch.IMetric,
      over: Partial<cloudwatch.AlarmProps> = {}
    ): cloudwatch.Alarm => {
      const made = new cloudwatch.Alarm(this, alarmId, {
        alarmDescription: description,
        alarmName: `${prefix}-${alarmId}`,
        comparisonOperator: cloudwatch.ComparisonOperator.GREATER_THAN_OR_EQUAL_TO_THRESHOLD,
        evaluationPeriods: 1,
        metric,
        threshold: 1,
        // A quiet night has no data points: that is fine, not a failure (the sweep alarm overrides this).
        treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
        ...over
      });
      made.addAlarmAction(new actions.SnsAction(topic));
      this.alarms.push(made);
      return made;
    };
    const sum = (metric: cloudwatch.Metric): cloudwatch.Metric => metric.with({ period: five, statistic: "Sum" });

    // HTTP API: server errors, as a share of requests once there are a few of them (one failed call is not a rate).
    const apiMetric = (metricName: string): cloudwatch.Metric =>
      new cloudwatch.Metric({
        dimensionsMap: { ApiId: api.api.apiId, Stage: httpStage.stageName },
        metricName,
        namespace: "AWS/ApiGateway",
        period: five,
        statistic: "Sum"
      });
    alarm(
      "ApiServerErrors",
      "The game API answered with 5xx: at least 3 in 5 minutes and 5 percent of requests",
      new cloudwatch.MathExpression({
        // MAX([calls, 1]) is refused (a metric and a number in one array); IF takes a metric and a number.
        expression: "IF(errors >= 3, 100 * errors / IF(calls > 0, calls, 1), 0)",
        period: five,
        usingMetrics: { calls: apiMetric("Count"), errors: apiMetric("5xx") }
      }),
      { threshold: 5 }
    );
    alarm("GameErrors", "The game Lambda failed", sum(game.metricErrors()));
    alarm("GameThrottles", "The game Lambda was throttled", sum(game.metricThrottles()));
    alarm("GameActionErrors", "A game action threw (the log says internal)", gameErrors);
    alarm("PurgeErrors", "The purge Lambda failed", sum(purge.metricErrors()));

    // Turn service.
    alarm("TurnErrors", "The turn Lambda failed (a game could not be resolved in the sweep)", sum(turn.metricErrors()));
    alarm(
      "TurnDeadLetters",
      "Messages are in the turn dead-letter queue: a turn invocation gave up",
      sum(api.turn.deadLetters.metricApproximateNumberOfMessagesVisible())
    );
    alarm(
      "PurgeDeadLetters",
      "Messages are in the purge dead-letter queue: an expired game was not cleaned up",
      sum(purgeFailures.metricApproximateNumberOfMessagesVisible())
    );
    alarm(
      "StuckTurns",
      "A game could not be resolved: contention after retries, a failed push after the commit, or failed games in the sweep",
      stuck
    );
    alarm(
      "SweepNotRunning",
      "The deadline sweep has not run for 5 minutes (it runs every minute)",
      sum(turn.metricInvocations()),
      {
        comparisonOperator: cloudwatch.ComparisonOperator.LESS_THAN_THRESHOLD,
        // Missing data here is the failure itself: no invocations means no data points.
        treatMissingData: cloudwatch.TreatMissingData.BREACHING
      }
    );

    // Jobs: an execution that failed after its retries (the game is marked stuck), and stream records the pipe could not deliver.
    const jobsMetric = (metric: cloudwatch.Metric): cloudwatch.Metric =>
      metric.with({ period: five, statistic: "Sum" });
    // Every way an execution ends badly: failed (the Catch's end, or a job naming no game), timed out, aborted.
    const jobsFailed = new cloudwatch.MathExpression({
      expression: "failed + timedOut + aborted",
      label: "Jobs failed, timed out or aborted",
      period: five,
      usingMetrics: {
        aborted: jobsMetric(jobs.metricAborted()),
        failed: jobsMetric(jobs.metricFailed()),
        timedOut: jobsMetric(jobs.metricTimedOut())
      }
    });
    alarm("JobsFailed", "A background job failed (failed, timed out or aborted): its game may be stuck", jobsFailed);
    alarm(
      "JobDeadLetters",
      "Messages are in the job pipe's dead-letter queue: a job item never started its execution",
      sum(jobDeadLetters.metricApproximateNumberOfMessagesVisible())
    );

    // DynamoDB: throttle events are table-wide metrics; system errors come per operation (at most 10 metrics in an alarm).
    const tableMetric = (metricName: string): cloudwatch.Metric =>
      api.table.metric(metricName, { period: five, statistic: "Sum" });
    const tableThrottles = new cloudwatch.MathExpression({
      expression: "reads + writes",
      period: five,
      usingMetrics: { reads: tableMetric("ReadThrottleEvents"), writes: tableMetric("WriteThrottleEvents") }
    });
    const tableSystemErrors = api.table.metricSystemErrorsForOperations({ operations: tableOperations, period: five });
    alarm("TableThrottles", "DynamoDB throttled reads or writes on the game table", tableThrottles);
    alarm("TableSystemErrors", "DynamoDB system errors on the game table", tableSystemErrors);

    // RUM: the monitor and an unauthenticated identity that may do one thing, put events to this monitor.
    const monitorName = prefix;
    const pool = new cognito.CfnIdentityPool(this, "RumIdentityPool", {
      allowUnauthenticatedIdentities: true,
      identityPoolName: `${prefix}Rum`
    });
    const guest = new iam.Role(this, "RumGuest", {
      assumedBy: new iam.FederatedPrincipal(
        "cognito-identity.amazonaws.com",
        {
          StringEquals: { "cognito-identity.amazonaws.com:aud": pool.ref },
          "ForAnyValue:StringLike": { "cognito-identity.amazonaws.com:amr": "unauthenticated" }
        },
        "sts:AssumeRoleWithWebIdentity"
      ),
      description: "Browsers without sign-in: may only send RUM events to this stage's monitor"
    });
    guest.addToPolicy(
      new iam.PolicyStatement({
        actions: ["rum:PutRumEvents"],
        resources: [this.formatArn({ resource: "appmonitor", resourceName: monitorName, service: "rum" })]
      })
    );
    new cognito.CfnIdentityPoolRoleAttachment(this, "RumRoles", {
      identityPoolId: pool.ref,
      roles: { unauthenticated: guest.roleArn }
    });
    this.monitor = new rum.CfnAppMonitor(this, "Rum", {
      appMonitorConfiguration: {
        allowCookies: false,
        enableXRay: false,
        guestRoleArn: guest.roleArn,
        identityPoolId: pool.ref,
        sessionSampleRate: rumSessionSampleRate,
        // No "http": request URLs would include the socket token and OAuth codes that travel in query strings.
        telemetries: ["errors", "performance"]
      },
      customEvents: { status: "ENABLED" },
      cwLogEnabled: false,
      domain: siteDomain(stage),
      name: monitorName
    });
    new CfnOutput(this, "RumAppMonitorId", { value: this.monitor.attrId });
    new CfnOutput(this, "RumIdentityPoolId", { value: pool.ref });
    new CfnOutput(this, "RumRegion", { value: this.region });

    // Dashboard.
    const rumMetric = (metricName: string, statistic = "Sum"): cloudwatch.Metric =>
      new cloudwatch.Metric({
        dimensionsMap: { application_name: monitorName },
        metricName,
        namespace: "AWS/RUM",
        period: five,
        statistic
      });
    const insights = (title: string, query: string, group: logs.ILogGroup): cloudwatch.LogQueryWidget =>
      new cloudwatch.LogQueryWidget({
        height: 6,
        logGroupNames: [group.logGroupName],
        queryLines: query.split("\n"),
        title,
        width: 12
      });
    const graph = (title: string, left: cloudwatch.IMetric[], right?: cloudwatch.IMetric[]): cloudwatch.GraphWidget =>
      new cloudwatch.GraphWidget({ height: 6, left, right, title, width: 8 });
    this.dashboard = new cloudwatch.Dashboard(this, "Dashboard", {
      dashboardName: `${prefix}-Overview`,
      defaultInterval: Duration.days(1),
      widgets: [
        [new cloudwatch.TextWidget({ height: 1, markdown: `# Spanish Diplomacy ${stage.name}`, width: 24 })],
        [
          insights(
            "Requests by action and outcome (last day)",
            `fields action, outcome\n| filter ispresent(action)\n| stats count(*) as n, avg(durationMs) as avgMs by action, outcome\n| sort n desc\n| limit 50`,
            gameLogs
          ),
          insights(
            "Failed or slow actions",
            `fields @timestamp, action, outcome, durationMs, gameId\n| filter outcome = "${internalOutcome}" or durationMs > 3000\n| sort @timestamp desc\n| limit 30`,
            gameLogs
          )
        ],
        [
          graph("Requests and errors", [requests, apiMetric("Count")], [gameErrors, apiMetric("5xx")]),
          graph("Turns resolved and stuck", [resolved], [stuck]),
          graph("Turn resolution time (ms)", [
            resolveMs.with({ statistic: "Average" }),
            resolveMs.with({ statistic: "Maximum" })
          ])
        ],
        [
          graph("Lambda duration (ms)", [
            game.metricDuration({ period: five }),
            turn.metricDuration({ period: five }),
            worker.metricDuration({ period: five })
          ]),
          graph("Lambda errors and throttles", [
            sum(game.metricErrors()),
            sum(turn.metricErrors()),
            sum(game.metricThrottles())
          ]),
          graph("Dead letters", [
            sum(api.turn.deadLetters.metricApproximateNumberOfMessagesVisible()),
            sum(purgeFailures.metricApproximateNumberOfMessagesVisible()),
            sum(jobDeadLetters.metricApproximateNumberOfMessagesVisible())
          ])
        ],
        [
          graph("DynamoDB consumed capacity", [
            api.table.metricConsumedReadCapacityUnits({ period: five }),
            api.table.metricConsumedWriteCapacityUnits({ period: five })
          ]),
          graph("DynamoDB throttles and errors", [tableThrottles, tableSystemErrors]),
          graph("Sweep invocations", [sum(turn.metricInvocations())])
        ],
        [
          graph("Jobs started and failed", [jobsMetric(jobs.metricStarted())], [jobsFailed]),
          graph("Job duration (ms)", [
            jobs.metricTime({ period: five, statistic: "Average" }),
            jobs.metricTime({ period: five, statistic: "Maximum" })
          ]),
          graph("Worker errors", [sum(worker.metricErrors())])
        ],
        [
          graph("RUM sessions and page views", [rumMetric("SessionCount"), rumMetric("PageViewCount")]),
          graph("RUM errors", [rumMetric("JsErrorCount")]),
          graph("RUM largest contentful paint (ms)", [rumMetric("WebVitalsLargestContentfulPaint", "p75")])
        ]
      ]
    });
    new CfnOutput(this, "DashboardName", { value: this.dashboard.dashboardName });
  }
}

export interface BudgetStackProps extends StackProps {
  readonly alarmEmail: string;
}

/**
 * The account's monthly cost alarm, created once (by the prod app: dev and prod share the account,
 * so a budget per stage would double every mail). One budget with three notifications on actual
 * spend at $25, $40 and $50, and a fourth when the forecast says $50 will be passed.
 * Alarms only: nothing is switched off. A budget's first two are free.
 */
export class BudgetStack extends Stack {
  constructor(scope: Construct, id: string, props: BudgetStackProps) {
    super(scope, id, props);
    const subscribers = [{ address: props.alarmEmail, subscriptionType: "EMAIL" }];
    const notification = (
      threshold: number,
      notificationType: "ACTUAL" | "FORECASTED"
    ): budgets.CfnBudget.NotificationWithSubscribersProperty => ({
      notification: {
        comparisonOperator: "GREATER_THAN",
        notificationType,
        threshold,
        thresholdType: "ABSOLUTE_VALUE"
      },
      subscribers
    });
    new budgets.CfnBudget(this, "Monthly", {
      budget: {
        budgetLimit: { amount: budgetLimitUsd, unit: "USD" },
        budgetName: "SpanishDiplomacyMonthly",
        budgetType: "COST",
        timeUnit: "MONTHLY"
      },
      notificationsWithSubscribers: [
        ...budgetThresholdsUsd.map((usd) => notification(usd, "ACTUAL")),
        notification(budgetLimitUsd, "FORECASTED")
      ]
    });
    new CfnOutput(this, "BudgetName", { value: "SpanishDiplomacyMonthly" });
  }
}
