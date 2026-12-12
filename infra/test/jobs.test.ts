import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import type { App } from "aws-cdk-lib";
import { Template } from "aws-cdk-lib/assertions";
import { buildApp } from "../lib/app.ts";
import { stages, type StageName } from "../lib/config.ts";
import { unreadableJob } from "../lib/jobs.ts";
import { check, type PolicyDocument } from "./policy-coverage.ts";
import { testParams } from "./support.ts";

type Props = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const apps = new Map<StageName, App>();
const app = (stage: StageName): App => {
  const made = apps.get(stage) ?? buildApp(stage, testParams);
  apps.set(stage, made);
  return made;
};
const template = (stage: StageName, suffix: string): Template =>
  Template.fromStack(app(stage).node.findChild(`${stages[stage].stackPrefix}${suffix}`) as never);
const api = (stage: StageName): Template => template(stage, "GameApi");
const resources = (t: Template, type: string): [string, Props][] => Object.entries(t.findResources(type)) as never;
const one = (t: Template, type: string): Props => {
  const found = resources(t, type);
  assert.equal(found.length, 1, type);
  return found[0]![1]["Properties"];
};
/** The statements of the inline policies attached to the role whose logical id starts with `rolePrefix`. */
const roleStatements = (t: Template, rolePrefix: string): Props[] =>
  resources(t, "AWS::IAM::Policy")
    .filter(([, p]) => (p["Properties"].Roles as Props[]).some((r) => String(r["Ref"]).startsWith(rolePrefix)))
    .flatMap(([, p]) => p["Properties"].PolicyDocument.Statement as Props[]);
const actionsOf = (statements: Props[]): string[] => statements.flatMap((s) => [s["Action"]].flat());
const definition = (t: Template): Props => {
  const parts = one(t, "AWS::StepFunctions::StateMachine").DefinitionString["Fn::Join"][1] as unknown[];
  return JSON.parse(parts.map((p) => (typeof p === "string" ? p : "REF")).join("")) as Props;
};
/** A JOB item's new image, as DynamoDB writes it and the pipe passes it on. */
const image = (fields: Record<string, string | number>): Props => ({
  image: Object.fromEntries(
    Object.entries(fields).map(([k, v]) => [k, typeof v === "number" ? { N: String(v) } : { S: v }])
  )
});

/**
 * Just enough of Step Functions' JSONPath states to follow the job from the state machine's input to the
 * first task: Choice (IsPresent, StringEquals), Pass (InputPath, Parameters, ResultPath) and Fail. Like
 * Step Functions, reading a missing path raises.
 */
type States = Record<string, Props>;
type Outcome = { task: string; payload: unknown } | { fail: string };
function lookup(doc: unknown, path: string): { found: boolean; value?: unknown } {
  let current = doc;
  for (const part of path.slice(1).match(/\.[A-Za-z0-9_]+|\[\d+\]/gu) ?? []) {
    if (part.startsWith("[")) {
      const index = Number(part.slice(1, -1));
      if (!Array.isArray(current) || index >= current.length) return { found: false };
      current = current[index] as unknown;
    } else {
      const key = part.slice(1);
      if (current === null || typeof current !== "object" || Array.isArray(current) || !(key in current))
        return { found: false };
      current = (current as Record<string, unknown>)[key];
    }
  }
  return { found: true, value: current };
}
function read(doc: unknown, path: string): unknown {
  const found = lookup(doc, path);
  if (!found.found) throw new Error(`States.Runtime: ${path} is missing`);
  return found.value;
}
function fill(template: Props, input: unknown): Props {
  return Object.fromEntries(
    Object.entries(template).map(([key, value]) => {
      if (!key.endsWith(".$")) return [key, value];
      const parse = /^States\.StringToJson\((.+)\)$/u.exec(String(value));
      return [key.slice(0, -2), parse ? JSON.parse(String(read(input, parse[1]!))) : read(input, String(value))];
    })
  );
}
function place(doc: Props, resultPath: string, value: unknown): Props {
  return { ...doc, [resultPath.slice(2)]: value };
}
function runStates(states: States, start: string, input: unknown): Outcome {
  let name = start;
  let doc = input;
  for (let steps = 0; steps < 50; steps++) {
    const state = states[name]!;
    if (state["Type"] === "Fail") return { fail: state["Error"] as string };
    if (state["Type"] === "Task") {
      const parameters = state["Parameters"] as Props;
      return { payload: read(doc, parameters["Payload.$"] as string), task: name };
    }
    if (state["Type"] === "Choice") {
      const rule = (state["Choices"] as Props[]).find((r) =>
        "IsPresent" in r
          ? lookup(doc, r["Variable"] as string).found === r["IsPresent"]
          : read(doc, r["Variable"] as string) === r["StringEquals"]
      );
      name = (rule?.["Next"] ?? state["Default"]) as string;
      continue;
    }
    assert.equal(state["Type"], "Pass", name);
    const effective = state["InputPath"] === undefined ? doc : read(doc, state["InputPath"] as string);
    const output = state["Parameters"] === undefined ? effective : fill(state["Parameters"] as Props, effective);
    doc = state["ResultPath"] === undefined ? output : place(doc as Props, state["ResultPath"] as string, output);
    name = state["Next"] as string;
  }
  throw new Error("no end");
}

const worker = (t: Template): Props =>
  resources(t, "AWS::Lambda::Function").find(([id]) => id.startsWith("JobsWorker"))![1]["Properties"];

for (const stage of ["dev", "prod"] as const) {
  test(`${stage}: the pipe starts one standard execution per new job item, and parks what it cannot deliver`, () => {
    const t = api(stage);
    const pipe = one(t, "AWS::Pipes::Pipe");
    assert.deepEqual(pipe.Source, { "Fn::GetAtt": [resources(t, "AWS::DynamoDB::Table")[0]![0], "StreamArn"] });
    assert.deepEqual(JSON.parse(pipe.SourceParameters.FilterCriteria.Filters[0].Pattern), {
      dynamodb: { NewImage: { SK: { S: [{ prefix: "JOB#" }] } } },
      eventName: ["INSERT"]
    });
    const source = pipe.SourceParameters.DynamoDBStreamParameters;
    assert.equal(source.BatchSize, 1);
    assert.ok(source.DeadLetterConfig.Arn["Fn::GetAtt"][0].startsWith("JobsDeadLetters"));
    assert.ok(source.MaximumRetryAttempts > 0, "a failing record does not block the shard forever");
    assert.ok(pipe.Target["Ref"].startsWith("JobsStateMachine"));
    assert.equal(pipe.TargetParameters.StepFunctionStateMachineParameters.InvocationType, "FIRE_AND_FORGET");
    assert.equal(pipe.TargetParameters.InputTemplate, '{"image": <$.dynamodb.NewImage>}');
    assert.equal(pipe.Name, `${stages[stage].stackPrefix}-Jobs`);
    assert.equal(one(t, "AWS::StepFunctions::StateMachine").StateMachineType, "STANDARD");
  });

  test(`${stage}: the worker gets the job the item names, from an array or not`, () => {
    const states = definition(api(stage)).States as States;
    const run = (input: unknown): Outcome => runStates(states, "Unwrap", input);
    assert.deepEqual(run(image({ SK: "JOB#setup", gameId: "g1", kind: "setup" })), {
      payload: { gameId: "g1", kind: "setup" },
      task: "Work"
    });
    // A batch of one arrives as an array.
    assert.deepEqual(run([image({ SK: "JOB#resolve#3", gameId: "g1", kind: "resolve", turnNumber: 3 })]), {
      payload: { gameId: "g1", kind: "resolve", turnNumber: 3 },
      task: "Work"
    });
  });

  test(`${stage}: a job item that names its game but cannot be read marks the game failed; one with no game just fails`, () => {
    const states = definition(api(stage)).States as States;
    const run = (input: unknown): Outcome => runStates(states, "Unwrap", input);
    const failed = { payload: { error: unreadableJob, gameId: "g1", kind: "fail" }, task: "RecordFailure" };
    assert.deepEqual(run(image({ SK: "JOB#other", gameId: "g1", kind: "other" })), failed);
    assert.deepEqual(run(image({ SK: "JOB#resolve#3", gameId: "g1", kind: "resolve" })), failed, "no turn");
    assert.deepEqual(run([image({ SK: "JOB#setup", gameId: "g1" })]), failed, "no kind");
    assert.deepEqual(run(image({ SK: "JOB#setup", kind: "setup" })), { fail: "UnknownJob" });
    assert.deepEqual(run({ unexpected: true }), { fail: "UnknownJob" });
    assert.deepEqual(run([]), { fail: "UnknownJob" });
    assert.equal(states[states["RecordFailure"]!.Next as string]!.Type, "Fail");
  });

  test(`${stage}: the worker is retried, Lambda's own refusals more often, then the failure is reported with the job and the cause`, () => {
    const states = definition(api(stage)).States as States;
    const work = states["Work"]!;
    assert.deepEqual(
      (work.Retry as Props[]).map((r) => [r["ErrorEquals"], r["MaxAttempts"], r["IntervalSeconds"], r["BackoffRate"]]),
      [
        [
          [
            "Lambda.TooManyRequestsException",
            "Lambda.ServiceException",
            "Lambda.AWSLambdaException",
            "Lambda.SdkClientException"
          ],
          6,
          2,
          2
        ],
        [["States.ALL"], 3, 5, 2]
      ]
    );
    const caught = (work.Catch as Props[])[0]!;
    assert.deepEqual(caught["ErrorEquals"], ["States.ALL"]);
    const afterCatch = (job: Props, error: Props): Outcome =>
      runStates(states, caught["Next"] as string, place(job, caught["ResultPath"] as string, error));
    const cause = JSON.stringify({ errorMessage: "boom", errorType: "Error" });
    assert.deepEqual(afterCatch({ gameId: "g1", kind: "resolve", turnNumber: 3 }, { Cause: cause, Error: "Error" }), {
      payload: { error: cause, gameId: "g1", kind: "fail", turnNumber: 3 },
      task: "RecordFailure"
    });
    assert.deepEqual(afterCatch({ gameId: "g1", kind: "setup" }, { Error: "States.Timeout" }), {
      payload: { error: "States.Timeout", gameId: "g1", kind: "fail" },
      task: "RecordFailure"
    });
  });

  test(`${stage}: the worker is the turn function's size, two minutes, on ARM, with the stage's log level`, () => {
    const t = api(stage);
    const fn = worker(t);
    assert.equal(fn.Timeout, 120);
    assert.equal(fn.MemorySize, 1024);
    assert.deepEqual(fn.Architectures, ["arm64"]);
    const env = fn.Environment.Variables;
    assert.equal(env.STAGE, stage);
    assert.equal(env.LOG_LEVEL, stages[stage].logLevel);
    for (const name of ["TABLE_NAME", "SOCKET_ENDPOINT", "VAPID_SECRET_ID"]) assert.ok(env[name], name);
    const tableActions = (prefix: string): string[] =>
      actionsOf(roleStatements(t, prefix))
        .filter((a) => a.startsWith("dynamodb:"))
        .sort();
    assert.deepEqual(tableActions("JobsWorkerServiceRole"), tableActions("TurnFunctionServiceRole"));
    const actions = actionsOf(roleStatements(t, "JobsWorkerServiceRole"));
    for (const action of ["kms:GenerateRandom", "execute-api:ManageConnections", "secretsmanager:GetSecretValue"])
      assert.ok(actions.includes(action), action);
  });

  test(`${stage}: only the pipe starts executions and only the state machine invokes the worker; the game Lambda reaches neither`, () => {
    const t = api(stage);
    const holders = (pattern: RegExp): string[] =>
      resources(t, "AWS::IAM::Policy")
        .filter(([, p]) => actionsOf(p["Properties"].PolicyDocument.Statement as Props[]).some((a) => pattern.test(a)))
        .flatMap(([, p]) => (p["Properties"].Roles as Props[]).map((r) => String(r["Ref"])));
    assert.deepEqual(
      holders(/^states:/u).map((r) => r.replace(/[0-9A-F]{8}$/u, "")),
      ["JobsPipeRole"]
    );
    assert.deepEqual(
      holders(/^lambda:Invoke/u).map((r) => r.replace(/[0-9A-F]{8}$/u, "")),
      ["JobsStateMachineRole"]
    );
    const game = actionsOf(roleStatements(t, "GameServiceRole"));
    assert.ok(game.length > 0);
    for (const action of game) assert.doesNotMatch(action, /^(states|lambda|pipes):/u);
  });

  test(`${stage}: every Lambda of the game API logs at the stage's level`, () => {
    const functions = resources(api(stage), "AWS::Lambda::Function");
    assert.ok(functions.length >= 7);
    for (const [id, fn] of functions)
      assert.equal(fn["Properties"].Environment?.Variables?.LOG_LEVEL, stages[stage].logLevel, id);
  });

  test(`${stage}: failed jobs and the pipe's dead letters raise alarms; the dashboard shows the jobs`, () => {
    const t = template(stage, "Monitoring");
    const alarms = resources(t, "AWS::CloudWatch::Alarm").map(([, a]) => a["Properties"]);
    const failed = alarms.find((a) => a.AlarmName === `${stages[stage].stackPrefix}-JobsFailed`)!;
    const counted = (failed.Metrics as Props[])
      .filter((m) => m["MetricStat"] !== undefined)
      .map((m) => `${m["MetricStat"].Metric.Namespace}/${m["MetricStat"].Metric.MetricName}`)
      .sort();
    assert.deepEqual(counted, [
      "AWS/States/ExecutionsAborted",
      "AWS/States/ExecutionsFailed",
      "AWS/States/ExecutionsTimedOut"
    ]);
    const letters = alarms.find((a) => a.AlarmName === `${stages[stage].stackPrefix}-JobDeadLetters`)!;
    assert.equal(letters.MetricName, "ApproximateNumberOfMessagesVisible");
    for (const alarm of [failed, letters]) assert.equal(alarm.AlarmActions.length, 1);
    const body = JSON.stringify(one(t, "AWS::CloudWatch::Dashboard").DashboardBody);
    for (const metric of ["ExecutionsStarted", "ExecutionsFailed", "ExecutionTime"])
      assert.ok(body.includes(metric), metric);
  });
}

test("dev logs at debug and prod at info", () => {
  assert.equal(stages.dev.logLevel, "debug");
  assert.equal(stages.prod.logLevel, "info");
});

test("the dev boundary lets the pipe, the state machine and the worker do everything their roles grant", () => {
  const boundary = JSON.parse(
    readFileSync(new URL("../bootstrap/dev-boundary-policy.json", import.meta.url), "utf8")
  ) as PolicyDocument;
  const t = api("dev");
  for (const role of ["JobsPipeRole", "JobsStateMachineRole", "JobsWorkerServiceRole"]) {
    const actions = actionsOf(roleStatements(t, role));
    assert.ok(actions.length > 0, role);
    // Resources are CloudFormation references here, so the check is by action; the boundary's patterns are SpanishDiplomacyDev*.
    const gaps = check(
      [boundary],
      actions.map((action) => ({ action, why: role }))
    ).gaps;
    assert.deepEqual(
      gaps.map((g) => g.action),
      [],
      role
    );
  }
});
