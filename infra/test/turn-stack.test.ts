import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
import { test } from "node:test";
import { App } from "aws-cdk-lib";
import { Match, Template } from "aws-cdk-lib/assertions";
import { bundleLambda } from "../lib/game-lambda.ts";
import { TurnStack } from "../lib/turn-stack.ts";
import { config } from "../lib/config.ts";

const build = (): Template => {
  const app = new App();
  return Template.fromStack(
    new TurnStack(app, "SpanishDiplomacyDevTurn", {
      env: config.env,
      stage: "dev",
      tableArn: "arn:aws:dynamodb:us-east-1:756988898359:table/games",
      tableName: "games"
    })
  );
};

test("one Lambda, on Node 22, with the table and stage and no secrets", () => {
  const t = build();
  t.resourceCountIs("AWS::Lambda::Function", 1);
  t.hasResourceProperties("AWS::Lambda::Function", {
    Environment: { Variables: { STAGE: "dev", TABLE_NAME: "games" } },
    Handler: "index.handler",
    Runtime: "nodejs22.x",
    Timeout: 120
  });
});

test("a one-minute sweep rule wakes it", () => {
  const t = build();
  t.hasResourceProperties("AWS::Events::Rule", { ScheduleExpression: "rate(1 minute)", State: "ENABLED" });
  t.resourceCountIs("AWS::Events::Rule", 1);
});

test("logs are kept 30 days", () => {
  build().hasResourceProperties("AWS::Logs::LogGroup", { RetentionInDays: 30 });
});

test("failures go to a dead-letter queue after two retries, over TLS only", () => {
  const t = build();
  t.hasResourceProperties("AWS::Lambda::EventInvokeConfig", {
    MaximumRetryAttempts: 2,
    DestinationConfig: { OnFailure: { Destination: Match.anyValue() } }
  });
  t.resourceCountIs("AWS::SQS::Queue", 1);
  t.hasResourceProperties("AWS::SQS::QueuePolicy", {
    PolicyDocument: {
      Statement: Match.arrayWith([
        Match.objectLike({ Effect: "Deny", Condition: { Bool: { "aws:SecureTransport": "false" } } })
      ])
    }
  });
});

test("IAM: the table and its indexes, kms:GenerateRandom, nothing broader", () => {
  const t = build();
  const policies = Object.values(t.findResources("AWS::IAM::Policy")) as {
    Properties: { PolicyDocument: { Statement: { Action: string | string[]; Resource: unknown }[] } };
  }[];
  const all = policies.flatMap((p) => p.Properties.PolicyDocument.Statement);
  const dynamo = all.find((s) => [s.Action].flat().some((a) => a.startsWith("dynamodb:")))!;
  assert.deepEqual([dynamo.Action].flat().sort(), [
    "dynamodb:ConditionCheckItem",
    "dynamodb:DeleteItem",
    "dynamodb:GetItem",
    "dynamodb:PutItem",
    "dynamodb:Query",
    "dynamodb:UpdateItem"
  ]);
  assert.deepEqual(dynamo.Resource, [
    "arn:aws:dynamodb:us-east-1:756988898359:table/games",
    "arn:aws:dynamodb:us-east-1:756988898359:table/games/index/*"
  ]);
  const kms = all.find((s) => [s.Action].flat().includes("kms:GenerateRandom"))!;
  assert.equal(kms.Action, "kms:GenerateRandom");
  for (const statement of all) {
    for (const action of [statement.Action].flat())
      assert.doesNotMatch(action, /\*|dynamodb:(Scan|Batch|Delete(Table|Backup)|Create)/);
  }
});

test("the dev boundary and execution policy cover the turn service's resources", () => {
  const read = (
    file: string
  ): { Statement: { Sid: string; Action: string | string[]; Resource: string | string[] }[] } =>
    JSON.parse(readFileSync(new URL(`../bootstrap/${file}`, import.meta.url), "utf8")) as never;
  const boundary = read("dev-boundary-policy.json").Statement.flatMap((st) => [st.Action].flat());
  for (const action of [
    "dynamodb:GetItem",
    "dynamodb:Query",
    "dynamodb:PutItem",
    "dynamodb:UpdateItem",
    "dynamodb:DeleteItem",
    "dynamodb:ConditionCheckItem",
    "kms:GenerateRandom",
    "sqs:SendMessage"
  ])
    assert.ok(boundary.includes(action), action);
  const exec = {
    Statement: [...read("dev-cfn-exec-policy.json").Statement, ...read("dev-cfn-exec-data-policy.json").Statement]
  };
  const rules = exec.Statement.find((st) => st.Sid === "DevEventRules")!;
  const queues = exec.Statement.find((st) => st.Sid === "DevQueues")!;
  assert.match(String(rules.Resource), /rule\/SpanishDiplomacyDev\*$/);
  assert.match(String(queues.Resource), /:SpanishDiplomacyDev\*$/);
  for (const action of ["events:PutRule", "events:PutTargets"])
    assert.ok([rules.Action].flat().includes(action), action);
  for (const action of ["sqs:CreateQueue", "sqs:SetQueueAttributes"])
    assert.ok([queues.Action].flat().includes(action), action);
});

test("the code ships as one zip asset", () => {
  const t = build();
  const code = Object.values(t.findResources("AWS::Lambda::Function"))[0] as {
    Properties: { Code: { S3Key: string } };
  };
  assert.match(code.Properties.Code.S3Key, /\.zip$/);
});

test("no dev boundary statement grants data actions on every resource; only KMS random and logs may", () => {
  const boundary = JSON.parse(
    readFileSync(new URL("../bootstrap/dev-boundary-policy.json", import.meta.url), "utf8")
  ) as { Statement: { Sid: string; Action: string | string[]; Resource: string | string[] }[] };
  for (const st of boundary.Statement) {
    // The one named exception: ListStreams has no resource to name, it only works on "*".
    const data = [st.Action].flat().filter((a) => /^(dynamodb|sqs):/.test(a) && a !== "dynamodb:ListStreams");
    if (data.length > 0)
      assert.ok(
        [st.Resource].flat().every((r) => /SpanishDiplomacyDev\*/.test(r)),
        st.Sid
      );
  }
  const listStreams = boundary.Statement.filter((st) => [st.Action].flat().includes("dynamodb:ListStreams"));
  assert.equal(listStreams.length, 1);
  assert.equal(listStreams[0]!.Action, "dynamodb:ListStreams");
  const table = boundary.Statement.find((st) => st.Sid === "TurnServiceTable")!;
  assert.deepEqual(table.Resource, [
    "arn:aws:dynamodb:us-east-1:756988898359:table/SpanishDiplomacyDev*",
    "arn:aws:dynamodb:us-east-1:756988898359:table/SpanishDiplomacyDev*/index/*"
  ]);
  assert.equal(boundary.Statement.find((st) => st.Sid === "TurnServiceRandom")!.Resource, "*");
});

test("the bundle builds from a clean checkout layout: every input is the game's own source or the root install, and the handler is exported", () => {
  const out = mkdtempSync(join(tmpdir(), "turn-bundle-"));
  const result = bundleLambda("turn.ts", out);
  assert.equal(result.errors.length, 0);
  const inputs = Object.keys(result.metafile?.inputs ?? {});
  assert.ok(inputs.some((i) => i.endsWith("src/server/lambda/turn.ts")));
  assert.ok(
    inputs.some((i) => i.includes("node_modules/zod/")),
    "needs the root install (npm ci) for zod"
  );
  for (const input of inputs) assert.ok(!input.includes("infra/node_modules"), input);
  assert.match(readFileSync(join(out, "index.js"), "utf8"), /handler/);
  rmSync(out, { force: true, recursive: true });
});

test("push: with a key secret named, the Lambda reads that one secret and nothing else; without, it has none", () => {
  const withKey = (): Template =>
    Template.fromStack(
      new TurnStack(new App(), "SpanishDiplomacyDevTurn", {
        env: config.env,
        stage: "dev",
        tableArn: "arn:aws:dynamodb:us-east-1:756988898359:table/games",
        tableName: "games",
        vapid: { secretName: "spanish-diplomacy/dev/vapid-private-key", subject: "https://dev.example.com" }
      })
    );
  const t = withKey();
  t.hasResourceProperties("AWS::Lambda::Function", {
    Environment: {
      Variables: {
        VAPID_SECRET_ID: "spanish-diplomacy/dev/vapid-private-key",
        VAPID_SUBJECT: "https://dev.example.com"
      }
    }
  });
  const policies = Object.values(t.findResources("AWS::IAM::Policy")) as {
    Properties: { PolicyDocument: { Statement: { Action: string | string[]; Resource: unknown }[] } };
  }[];
  const secret = policies
    .flatMap((p) => p.Properties.PolicyDocument.Statement)
    .filter((s) => [s.Action].flat().some((a) => a.startsWith("secretsmanager:")));
  assert.equal(secret.length, 1);
  assert.equal(secret[0]!.Action, "secretsmanager:GetSecretValue");
  assert.match(JSON.stringify(secret[0]!.Resource), /:secret:spanish-diplomacy\/dev\/vapid-private-key-\?\?\?\?\?\?"/u);
  assert.doesNotMatch(JSON.stringify(build().toJSON()), /secretsmanager|VAPID/u);
  // The dev boundary allows exactly that read, for the dev secret only.
  const boundary = JSON.parse(
    readFileSync(new URL("../bootstrap/dev-boundary-policy.json", import.meta.url), "utf8")
  ) as { Statement: { Action: string | string[]; Resource: string | string[] }[] };
  const read = boundary.Statement.filter((s) => [s.Action].flat().includes("secretsmanager:GetSecretValue"));
  assert.equal(read.length, 1);
  assert.equal(
    read[0]!.Resource,
    "arn:aws:secretsmanager:us-east-1:756988898359:secret:spanish-diplomacy/dev/vapid-private-key-??????"
  );
});
