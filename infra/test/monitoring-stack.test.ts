import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import type { App } from "aws-cdk-lib";
import { Match, Template } from "aws-cdk-lib/assertions";
import { buildApp } from "../lib/app.ts";
import type { DeployParams, StageName } from "../lib/config.ts";
import {
  budgetLimitUsd,
  budgetThresholdsUsd,
  gameErrorPattern,
  gameFields,
  gameRequestPattern,
  internalOutcome,
  rumSessionSampleRate,
  stuckOutcomes,
  stuckTurnPattern,
  turnFields,
  turnResolvedPattern
} from "../lib/monitoring-stack.ts";
import { importsOf } from "./policy-coverage.ts";
import type { ActionLog } from "../../src/server/http/types.ts";
import type { LogLine } from "../../src/server/turn/resolve.ts";

const params: DeployParams = {
  devAllowedEmails: ["gate@example.com"],
  devGoogleClientId: "gate.apps.googleusercontent.com",
  devGatePublicKey: "-----BEGIN PUBLIC KEY-----\nabc\n-----END PUBLIC KEY-----",
  apiAllowedEmails: ["friend@example.com"],
  apiGoogleClientId: "api-client.apps.googleusercontent.com",
  alarmEmail: "owner@example.com"
};
type Props = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const apps = new Map<string, App>();
const app = (stage: StageName | "all", over: Partial<DeployParams> = {}): App => {
  const key = `${stage}${"alarmEmail" in over ? "none" : ""}`;
  const made = apps.get(key) ?? buildApp(stage, { ...params, ...over });
  apps.set(key, made);
  return made;
};
const monitoring = (stage: StageName): Template =>
  Template.fromStack(
    app(stage).node.findChild(stage === "dev" ? "SpanishDiplomacyDevMonitoring" : "SpanishDiplomacyMonitoring") as never
  );
const resources = (t: Template, type: string): Props[] => Object.values(t.findResources(type)) as Props[];
const stackIds = (a: App): string[] =>
  a.node.children
    .filter((c) => "templateOptions" in c)
    .map((c) => c.node.id)
    .sort();

test("monitoring exists only with an alarm email, and the budget only once, in prod's app", () => {
  assert.deepEqual(stackIds(app("prod", { alarmEmail: undefined })), [
    "SpanishDiplomacyGameApi",
    "SpanishDiplomacyGithubDeploy",
    "SpanishDiplomacySite"
  ]);
  assert.deepEqual(
    stackIds(app("prod")).filter((id) => /Monitoring|Budgets|Alerts/u.test(id)),
    ["SpanishDiplomacyAlerts", "SpanishDiplomacyBudgets", "SpanishDiplomacyMonitoring"]
  );
  assert.deepEqual(
    stackIds(app("dev")).filter((id) => /Monitoring|Budgets|Alerts/u.test(id)),
    ["SpanishDiplomacyDevAlerts", "SpanishDiplomacyDevMonitoring"]
  );
  assert.equal(stackIds(app("all")).filter((id) => /Budgets/u.test(id)).length, 1);
});

for (const stage of ["dev", "prod"] as const) {
  test(`every ${stage} alarm has an action: the stage's one alarm topic`, () => {
    const t = monitoring(stage);
    const alarms = resources(t, "AWS::CloudWatch::Alarm");
    assert.ok(alarms.length >= 12, `${String(alarms.length)} alarms`);
    for (const alarm of alarms) {
      const actions = alarm["Properties"].AlarmActions as unknown[];
      assert.equal(actions.length, 1, alarm["Properties"].AlarmName);
      assert.match(JSON.stringify(actions), /Alerts.*AlarmsTopic|Alerts.*Alarms/u);
    }
    assert.equal(resources(t, "AWS::SNS::Topic").length, 0, "no second topic");
  });

  test(`${stage} alarm names start with the stage prefix; quiet nights do not alarm, a silent sweep does`, () => {
    const t = monitoring(stage);
    const prefix = stage === "dev" ? "SpanishDiplomacyDev-" : "SpanishDiplomacy-";
    for (const alarm of resources(t, "AWS::CloudWatch::Alarm")) {
      const props = alarm["Properties"] as Props;
      assert.ok(String(props["AlarmName"]).startsWith(prefix), String(props["AlarmName"]));
      assert.equal(
        props["TreatMissingData"],
        props["AlarmName"] === `${prefix}SweepNotRunning` ? "breaching" : "notBreaching"
      );
    }
    t.hasResourceProperties("AWS::CloudWatch::Alarm", {
      AlarmName: `${prefix}SweepNotRunning`,
      ComparisonOperator: "LessThanThreshold",
      MetricName: "Invocations",
      Period: 300,
      Threshold: 1
    });
  });

  test(`${stage} alarms cover the API, both Lambdas, both dead-letter queues, stuck turns and DynamoDB`, () => {
    const t = monitoring(stage);
    const names = resources(t, "AWS::CloudWatch::Alarm").map((a) =>
      String(a["Properties"].AlarmName).replace(/^SpanishDiplomacy(Dev)?-/u, "")
    );
    for (const name of [
      "ApiServerErrors",
      "GameErrors",
      "GameThrottles",
      "TurnErrors",
      "TurnDeadLetters",
      "PurgeDeadLetters",
      "StuckTurns",
      "SweepNotRunning",
      "TableThrottles",
      "TableSystemErrors"
    ])
      assert.ok(names.includes(name), name);
    t.hasResourceProperties("AWS::CloudWatch::Alarm", {
      MetricName: "ApproximateNumberOfMessagesVisible",
      Namespace: "AWS/SQS"
    });
    t.hasResourceProperties("AWS::CloudWatch::Alarm", { MetricName: "Throttles", Namespace: "AWS/Lambda" });
  });

  test(`${stage} has a dashboard, a RUM monitor with a one-permission guest role, and the outputs`, () => {
    const t = monitoring(stage);
    t.resourceCountIs("AWS::CloudWatch::Dashboard", 1);
    const [monitor] = resources(t, "AWS::RUM::AppMonitor") as [Props];
    const config = monitor["Properties"].AppMonitorConfiguration as Props;
    assert.equal(config["SessionSampleRate"], rumSessionSampleRate);
    assert.equal(config["AllowCookies"], false);
    assert.deepEqual(config["Telemetries"], ["errors", "performance"]);
    assert.equal(monitor["Properties"].CwLogEnabled, false);
    t.hasResourceProperties("AWS::Cognito::IdentityPool", { AllowUnauthenticatedIdentities: true });
    const policies = resources(t, "AWS::IAM::Policy").flatMap(
      (p) => p["Properties"].PolicyDocument.Statement as Props[]
    );
    assert.equal(policies.length, 1);
    assert.deepEqual(policies[0]!["Action"], "rum:PutRumEvents");
    assert.match(
      JSON.stringify(policies[0]!["Resource"]),
      stage === "dev" ? /appmonitor\/SpanishDiplomacyDev"/u : /appmonitor\/SpanishDiplomacy"/u
    );
    const trust = JSON.stringify(resources(t, "AWS::IAM::Role")[0]!["Properties"].AssumeRolePolicyDocument);
    assert.match(trust, /unauthenticated/u);
    assert.deepEqual(
      Object.keys(t.toJSON().Outputs as Props)
        .filter((o) => o.startsWith("Rum"))
        .sort(),
      ["RumAppMonitorId", "RumIdentityPoolId", "RumRegion"]
    );
  });
}

test("dev monitoring roles carry the boundary, and dev resources are tagged stage=dev for the execution policy", () => {
  const t = monitoring("dev");
  for (const role of resources(t, "AWS::IAM::Role"))
    assert.equal(
      role["Properties"].PermissionsBoundary,
      "arn:aws:iam::756988898359:policy/spanish-diplomacy-dev-boundary"
    );
  t.hasResourceProperties("AWS::Cognito::IdentityPool", {
    IdentityPoolTags: Match.arrayWith([{ Key: "stage", Value: "dev" }])
  });
});

test("metric filters sit on the game, turn and worker log groups; no per-action metrics", () => {
  const t = monitoring("prod");
  const filters = resources(t, "AWS::Logs::MetricFilter");
  // The turn and worker logs feed the same turn metrics.
  assert.deepEqual([...new Set(filters.map((f) => f["Properties"].MetricTransformations[0].MetricName))].sort(), [
    "GameErrors",
    "GameRequests",
    "StuckTurns",
    "TurnResolveMs",
    "TurnsResolved"
  ]);
  for (const filter of filters) assert.equal(filter["Properties"].MetricTransformations[0].Dimensions, undefined);
});

test("the cost budget: one budget, $25, $40 and $50 by email, nothing that switches anything off", () => {
  const t = Template.fromStack(app("prod").node.findChild("SpanishDiplomacyBudgets") as never);
  t.resourceCountIs("AWS::Budgets::Budget", 1);
  const budget = resources(t, "AWS::Budgets::Budget")[0]!["Properties"] as Props;
  assert.equal(budget["Budget"].BudgetLimit.Amount, budgetLimitUsd);
  const subs = budget["NotificationsWithSubscribers"] as Props[];
  assert.deepEqual(
    subs.filter((s) => s["Notification"].NotificationType === "ACTUAL").map((s) => s["Notification"].Threshold),
    [...budgetThresholdsUsd]
  );
  assert.deepEqual(budgetThresholdsUsd, [25, 40, 50]);
  for (const s of subs)
    assert.deepEqual(s["Subscribers"], [{ Address: "owner@example.com", SubscriptionType: "EMAIL" }]);
  assert.equal(JSON.stringify(t.toJSON()).includes("Action"), false, "no budget actions");
});

test("every log group of both stages keeps 30 days", () => {
  for (const id of [
    "SpanishDiplomacyDevGameApi",
    "SpanishDiplomacyGameApi",
    "SpanishDiplomacyDevSite",
    "SpanishDiplomacySite"
  ]) {
    const t = Template.fromStack(app("all").node.findChild(id) as never);
    for (const group of resources(t, "AWS::Logs::LogGroup")) assert.equal(group["Properties"].RetentionInDays, 30, id);
  }
  for (const stage of ["dev", "prod"] as const)
    assert.equal(resources(monitoring(stage), "AWS::Logs::LogGroup").length, 0);
});

// Dev policies: the boundary lets the guest role put RUM events; the execution policy covers what the stack creates.
test("dev policies cover monitoring, within their size limit", () => {
  const read = (
    file: string
  ): { Statement: { Sid: string; Action: string | string[]; Resource: string | string[]; Condition?: unknown }[] } =>
    JSON.parse(readFileSync(new URL(`../bootstrap/${file}`, import.meta.url), "utf8")) as never;
  const boundary = read("dev-boundary-policy.json").Statement.find((s) =>
    [s.Action].flat().includes("rum:PutRumEvents")
  )!;
  assert.equal(boundary.Resource, "arn:aws:rum:us-east-1:756988898359:appmonitor/SpanishDiplomacyDev*");
  // The monitoring statements are split over the two execution policies to keep each under IAM's limit.
  const exec = {
    Statement: [...read("dev-cfn-exec-data-policy.json").Statement, ...read("dev-cfn-exec-policy.json").Statement]
  };
  const actions = exec.Statement.flatMap((s) => [s.Action].flat());
  for (const action of [
    "cloudwatch:PutMetricAlarm",
    "cloudwatch:DeleteAlarms",
    "cloudwatch:PutDashboard",
    "cloudwatch:DeleteDashboards",
    "logs:PutMetricFilter",
    "logs:DeleteMetricFilter",
    "rum:CreateAppMonitor",
    "rum:DeleteAppMonitor",
    "cognito-identity:CreateIdentityPool",
    "cognito-identity:DeleteIdentityPool",
    "cognito-identity:SetIdentityPoolRoles"
  ])
    assert.ok(actions.includes(action), action);
  for (const sid of ["DevAlarms", "DevDashboards", "DevDashboardTagging", "DevLogGroups", "DevRum"]) {
    const statement = exec.Statement.find((s) => s.Sid === sid)!;
    assert.match(JSON.stringify(statement.Resource), /SpanishDiplomacyDev/u, sid);
  }
  assert.equal(
    actions.some((a) => /^(cloudwatch|rum|cognito-identity|budgets):\*$/u.test(a)),
    false
  );
  assert.equal(
    actions.some((a) => a.startsWith("budgets:")),
    false,
    "dev makes no budget"
  );
  for (const file of ["dev-cfn-exec-policy.json", "dev-cfn-exec-data-policy.json", "dev-boundary-policy.json"]) {
    const size = JSON.stringify(
      JSON.parse(readFileSync(new URL(`../bootstrap/${file}`, import.meta.url), "utf8"))
    ).length;
    assert.ok(size <= 6144 - 600, `${file} is ${String(size)} characters`);
  }
  // Alarm names and the dashboard name are what the policy's patterns cover.
  const names = resources(monitoring("dev"), "AWS::CloudWatch::Alarm").map((a) => String(a["Properties"].AlarmName));
  for (const name of names) assert.match(name, /^SpanishDiplomacyDev/u);
  const dashboard = resources(monitoring("dev"), "AWS::CloudWatch::Dashboard")[0]!["Properties"] as Props;
  assert.match(String(dashboard["DashboardName"]), /^SpanishDiplomacyDev/u);
});

// --- The metric filter patterns, run against log lines typed with the code's own line types. ---

type Line = object;
/** Enough of CloudWatch's JSON filter syntax for our patterns: `$.a = "x"`, `$.a = *`, `*` inside strings, && || and parentheses. */
function matches(pattern: string, line: Line): boolean {
  const body = pattern.trim().replace(/^\{/u, "").replace(/\}$/u, "");
  const tokens = body.match(/\$\.[A-Za-z]+|"[^"]*"|&&|\|\||\(|\)|=|\*/gu) ?? [];
  let at = 0;
  const peek = (): string | undefined => tokens[at];
  const comparison = (): boolean => {
    const field = tokens[at++]!.slice(2);
    assert.equal(tokens[at++], "=");
    const value = tokens[at++]!;
    const actual = (line as Record<string, unknown>)[field];
    if (value === "*") return actual !== undefined;
    const wanted = value.slice(1, -1);
    if (wanted.includes("*"))
      return (
        typeof actual === "string" &&
        new RegExp(`^${wanted.replaceAll(/[.()[\]]/gu, "\\$&").replaceAll("*", ".*")}$`, "u").test(actual)
      );
    return actual === wanted;
  };
  const primary = (): boolean => {
    if (peek() === "(") {
      at++;
      const value = or();
      assert.equal(tokens[at++], ")");
      return value;
    }
    return comparison();
  };
  const and = (): boolean => {
    let value = primary();
    while (peek() === "&&") {
      at++;
      value = primary() && value;
    }
    return value;
  };
  const or = (): boolean => {
    let value = and();
    while (peek() === "||") {
      at++;
      value = and() || value;
    }
    return value;
  };
  const result = or();
  assert.equal(at, tokens.length, `unparsed: ${pattern}`);
  return result;
}

const turnLine = (outcome: LogLine["outcome"], extra: Partial<LogLine> = {}): LogLine => ({
  action: "ResolveTurn",
  durationMs: 1800,
  gameId: "g1",
  outcome,
  reason: "deadline",
  stage: "dev",
  time: "2026-12-01T10:00:00.000Z",
  turn: 3,
  ...extra
});
const gameLine = (outcome: string, extra: Partial<ActionLog> = {}): ActionLog => ({
  action: "SubmitOrders",
  durationMs: 42,
  gameId: "g1",
  outcome,
  stage: "dev",
  time: "2026-12-01T10:00:00.000Z",
  turn: 3,
  ...extra
});

test("the stuck-turn filter matches exactly the outcomes that mean a game could not be resolved", () => {
  for (const outcome of stuckOutcomes) assert.equal(matches(stuckTurnPattern, turnLine(outcome)), true, outcome);
  const calm: LogLine["outcome"][] = [
    "resolved",
    "not-ready",
    "already-resolved",
    "stopped",
    "ended",
    "turn-limit",
    "unknown-game",
    "refused"
  ];
  for (const outcome of calm) assert.equal(matches(stuckTurnPattern, turnLine(outcome)), false, outcome);
  // A game-action line with the same word is not a turn line.
  assert.equal(matches(stuckTurnPattern, gameLine("contention")), false);
  // The Lambda's own record when the sweep threw because games failed.
  assert.equal(
    matches(stuckTurnPattern, { errorMessage: "2 game(s) failed: g1:Error,g2:TypeError", errorType: "Error" }),
    true
  );
  assert.equal(matches(stuckTurnPattern, { errorMessage: "Task timed out after 120.00 seconds" }), false);
});

test("the filters use the field names the code logs", () => {
  // Typed above against ActionLog and LogLine; here the patterns must name those same fields.
  const line = turnLine("resolved");
  for (const field of Object.values(turnFields)) assert.ok(field in line, field);
  for (const field of Object.values(gameFields)) assert.ok(field in gameLine("ok"), field);
  assert.equal(matches(turnResolvedPattern, line), true);
  assert.equal(matches(turnResolvedPattern, turnLine("contention")), false);
  assert.equal(matches(gameRequestPattern, gameLine("ok")), true);
  assert.equal(matches(gameRequestPattern, { message: "START RequestId: x" }), false);
  assert.equal(matches(gameErrorPattern, gameLine(internalOutcome, { error: "Error: boom" })), true);
  assert.equal(matches(gameErrorPattern, gameLine("not-your-turn")), false);
  assert.equal(matches(gameErrorPattern, gameLine("ok")), false);
});

test("monitoring reads the game API and the alarm topic through imports of its own stage's stacks only", () => {
  for (const stage of ["dev", "prod"] as const) {
    const prefix = stage === "dev" ? "SpanishDiplomacyDev" : "SpanishDiplomacy";
    const exporters = new Set(importsOf(monitoring(stage).toJSON()).map((name) => name.split(":")[0]));
    assert.deepEqual([...exporters].sort(), [`${prefix}Alerts`, `${prefix}GameApi`]);
  }
});
