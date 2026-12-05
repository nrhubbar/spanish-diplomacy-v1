import assert from "node:assert/strict";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { test } from "node:test";
import { App } from "aws-cdk-lib";
import { Match, Template } from "aws-cdk-lib/assertions";
import { createHandler } from "../lambda/allow-list/index.mjs";
import { buildApp } from "../lib/app.ts";
import { googleSecretName, paramsFromEnv, stages, type DeployParams, type StageName } from "../lib/config.ts";
import { gameActions, throttle, treatyActions, treatyThrottle } from "../lib/game-api-stack.ts";
import { gameExpiry, gameTable } from "../../src/server/store/table.ts";

const params: DeployParams = {
  devAllowedEmails: ["gate@example.com"],
  devGoogleClientId: "gate.apps.googleusercontent.com",
  devGatePublicKey: "-----BEGIN PUBLIC KEY-----\nabc\n-----END PUBLIC KEY-----",
  apiAllowedEmails: ["Player@Example.com", "friend@example.com"],
  apiGoogleClientId: "api-client.apps.googleusercontent.com",
  alarmEmail: undefined
};
const apps = new Map<string, App>();
const stack = (stage: StageName, over: Partial<DeployParams> = {}): Template => {
  const key = `${stage}${JSON.stringify(over)}`;
  const app = apps.get(key) ?? buildApp(stage, { ...params, ...over });
  apps.set(key, app);
  return Template.fromStack(app.node.findChild(stage === "dev" ? "SpanishDiplomacyDevGameApi" : "SpanishDiplomacyGameApi") as never);
};
type Props = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const resources = (t: Template, type: string): Props[] => Object.values(t.findResources(type)) as Props[];

test("one route per public action, the same list the handlers have, and every route needs a verified token", () => {
  const source = readFileSync(new URL("../../src/server/http/types.ts", import.meta.url), "utf8");
  const listed = [...(/actionNames = \[([^\]]*)\]/su.exec(source)?.[1] ?? "").matchAll(/"([A-Za-z]+)"/gu)].map((m) => m[1]);
  assert.deepEqual([...gameActions].sort(), [...listed].sort());
  for (const stage of ["dev", "prod"] as const) {
    const t = stack(stage);
    // The WebSocket's routes ($connect and so on) are checked in socket-stack.test.ts.
    const routes = resources(t, "AWS::ApiGatewayV2::Route").filter((r) => !String(r["Properties"].RouteKey).startsWith("$"));
    assert.deepEqual(routes.map((r) => r["Properties"].RouteKey).sort(), gameActions.map((a) => `POST /${a}`).sort());
    for (const route of routes) {
      assert.equal(route["Properties"].AuthorizationType, "JWT");
      assert.ok(route["Properties"].AuthorizerId);
    }
    assert.equal(resources(t, "AWS::ApiGatewayV2::Authorizer").filter((a) => a["Properties"].AuthorizerType === "JWT").length, 1);
  }
});

test("the JWT authorizer trusts this stage's user pool and client only", () => {
  const t = stack("dev");
  t.hasResourceProperties("AWS::ApiGatewayV2::Authorizer", {
    AuthorizerType: "JWT",
    IdentitySource: ["$request.header.Authorization"],
    JwtConfiguration: { Audience: [{ Ref: Match.stringLikeRegexp("PlayersSite") }], Issuer: Match.anyValue() }
  });
});

test("throttling is set for about 20 players, and the stage deploys on its own", () => {
  assert.deepEqual(throttle, { burstLimit: 20, rateLimit: 10 });
  stack("prod").hasResourceProperties("AWS::ApiGatewayV2::Stage", { AutoDeploy: true, DefaultRouteSettings: { ThrottlingBurstLimit: 20, ThrottlingRateLimit: 10 }, StageName: "$default" });
});

test("the treaty, talk and advice routes are throttled on their own, below the stage's budget, and no other route is", () => {
  assert.deepEqual([...treatyActions], ["CreateDraft", "AmendDraft", "MarkDraft", "AbandonDraft", "EndAgreement", "ChatSay", "ChatAsk", "ChatOpenGroup", "ChatMute", "ChatReport", "ChatClearReport", "AdviseTreaty"]);
  for (const action of treatyActions) assert.ok((gameActions as readonly string[]).includes(action));
  assert.deepEqual(treatyThrottle, { burstLimit: 10, rateLimit: 5 });
  for (const stage of ["dev", "prod"] as const) {
    const apiStage = resources(stack(stage), "AWS::ApiGatewayV2::Stage").find((s) => s["Properties"].StageName === "$default")!;
    assert.deepEqual(Object.keys(apiStage["Properties"].RouteSettings).sort(), treatyActions.map((a) => `POST /${a}`).sort());
    for (const settings of Object.values(apiStage["Properties"].RouteSettings) as Props[]) assert.deepEqual(settings, { ThrottlingBurstLimit: 10, ThrottlingRateLimit: 5 });
    assert.deepEqual(apiStage["Properties"].DefaultRouteSettings, { ThrottlingBurstLimit: 20, ThrottlingRateLimit: 10 });
    // The settings name routes, so CloudFormation must create every route before the stage (a dev deploy failed without it).
    const all = stack(stage).toJSON()["Resources"] as Record<string, Props>;
    const routes = Object.keys(all).filter((id) => all[id]!["Type"] === "AWS::ApiGatewayV2::Route" && String(all[id]!["Properties"].RouteKey).startsWith("POST /"));
    assert.equal(routes.length, gameActions.length);
    for (const id of routes) assert.ok((apiStage["DependsOn"] as string[] | undefined)?.includes(id), `the stage waits for ${id}`);
  }
});

test("CORS admits the site's origin only (dev also admits the local page)", () => {
  const cors = (stage: StageName): Props => resources(stack(stage), "AWS::ApiGatewayV2::Api")[0]!["Properties"].CorsConfiguration;
  assert.deepEqual(cors("prod").AllowOrigins, ["https://spanish-diplomacy.nicholas-hubbard.com"]);
  assert.deepEqual(cors("dev").AllowOrigins, ["https://dev.spanish-diplomacy.nicholas-hubbard.com", "http://localhost:5173", "http://127.0.0.1:5173"]);
  assert.deepEqual(cors("prod").AllowMethods, ["POST"]);
  assert.equal(JSON.stringify(cors("prod")).includes("*"), false);
});

test("the table is the store's own table: keys, indexes, expiry, stream, on demand", () => {
  const t = stack("dev");
  const table = resources(t, "AWS::DynamoDB::Table")[0]!["Properties"];
  assert.equal(table.BillingMode, gameTable.billing);
  assert.deepEqual(table.KeySchema, [{ AttributeName: "PK", KeyType: "HASH" }, { AttributeName: "SK", KeyType: "RANGE" }]);
  assert.deepEqual((table.GlobalSecondaryIndexes as Props[]).map((i) => i["IndexName"]).sort(), gameTable.globalSecondaryIndexes.map((i) => i.name).sort());
  for (const index of table.GlobalSecondaryIndexes as Props[]) assert.equal(index["Projection"].ProjectionType, "ALL");
  assert.deepEqual(table.TimeToLiveSpecification, { AttributeName: gameTable.ttlAttribute, Enabled: true });
  assert.deepEqual(table.StreamSpecification, { StreamViewType: gameExpiry.streamViewType });
  assert.equal(JSON.stringify(t.toJSON()).includes("ProvisionedThroughput"), false);
});

test("the purge Lambda wakes only for the expiry deletions, and failed ones go to a queue", () => {
  const t = stack("dev");
  const mapping = resources(t, "AWS::Lambda::EventSourceMapping")[0]!["Properties"];
  assert.deepEqual(JSON.parse(mapping.FilterCriteria.Filters[0].Pattern), gameExpiry.eventFilter);
  assert.deepEqual(mapping.FunctionResponseTypes, ["ReportBatchItemFailures"]);
  assert.ok(mapping.DestinationConfig.OnFailure.Destination);
});

test("Cognito: Google only, no self sign-up, the code flow, and the allow-list at sign-up and at every token", () => {
  const t = stack("dev");
  t.hasResourceProperties("AWS::Cognito::UserPool", { AdminCreateUserConfig: { AllowAdminCreateUserOnly: true }, LambdaConfig: { PreSignUp: Match.anyValue(), PreTokenGeneration: Match.anyValue() } });
  const google = resources(t, "AWS::Cognito::UserPoolIdentityProvider");
  assert.equal(google.length, 1);
  assert.equal(google[0]!["Properties"].ProviderName, "Google");
  assert.equal(google[0]!["Properties"].ProviderDetails.client_id, params.apiGoogleClientId);
  // Without this the allow-list would refuse every sign-in: it wants the address verified.
  assert.equal(google[0]!["Properties"].AttributeMapping.email_verified, "email_verified");
  assert.equal(google[0]!["Properties"].AttributeMapping.email, "email");
  assert.match(JSON.stringify(google[0]!["Properties"].ProviderDetails.client_secret), /resolve:secretsmanager:spanish-diplomacy\/dev\/cognito-google-client-secret/u);
  t.hasResourceProperties("AWS::Cognito::UserPoolClient", { AllowedOAuthFlows: ["code"], GenerateSecret: false, SupportedIdentityProviders: ["Google"] });
  t.hasResourceProperties("AWS::Cognito::UserPoolDomain", { Domain: stages.dev.authDomainPrefix });
  assert.equal(stages.dev.authDomainPrefix === stages.prod.authDomainPrefix, false);
});

test("the sign-in lists are deploy parameters, separate per stage, and an empty list admits nobody", () => {
  const list = (t: Template): string => resources(t, "AWS::Lambda::Function").find((f) => f["Properties"].Environment?.Variables?.ALLOWED_EMAILS !== undefined)!["Properties"].Environment.Variables.ALLOWED_EMAILS;
  assert.equal(list(stack("dev")), "Player@Example.com,friend@example.com");
  assert.equal(list(stack("prod", { apiAllowedEmails: ["only-prod@example.com"] })), "only-prod@example.com");
  assert.equal(list(stack("dev", { apiAllowedEmails: [] })), "");
  assert.deepEqual(paramsFromEnv({ API_ALLOWED_EMAILS: " A@x.com,b@x.com,," }).apiAllowedEmails, ["a@x.com", "b@x.com"]);
  assert.deepEqual(paramsFromEnv({}).apiAllowedEmails, []);
  assert.equal(paramsFromEnv({ API_GOOGLE_CLIENT_ID: "id" }).apiGoogleClientId, "id");
  assert.equal(googleSecretName(stages.prod), "spanish-diplomacy/prod/cognito-google-client-secret");
  assert.equal(readFileSync(new URL("../lib/game-api-stack.ts", import.meta.url), "utf8").includes("@example.com"), false);
});

test("the game Lambda has the table, its indexes and random bytes, nothing broader", () => {
  const t = stack("dev");
  const game = resources(t, "AWS::Lambda::Function").find((f) => f["Properties"].Description?.startsWith("The game's public actions"))!;
  assert.equal(game["Properties"].Runtime, "nodejs22.x");
  assert.equal(game["Properties"].Environment.Variables.STAGE, "dev");
  const policies = resources(t, "AWS::IAM::Policy");
  const gamePolicy = policies.find((p) => JSON.stringify(p["Properties"].Roles).includes("GameServiceRole"))!;
  const statements = gamePolicy["Properties"].PolicyDocument.Statement as Props[];
  const dynamo = statements.find((s) => [s["Action"]].flat().some((a: string) => a.startsWith("dynamodb:")))!;
  assert.deepEqual([dynamo["Action"]].flat().sort(), ["dynamodb:BatchWriteItem", "dynamodb:ConditionCheckItem", "dynamodb:DeleteItem", "dynamodb:GetItem", "dynamodb:PutItem", "dynamodb:Query", "dynamodb:UpdateItem"]);
  assert.equal(dynamo["Resource"].length, 2);
  assert.ok(statements.some((s) => s["Action"] === "kms:GenerateRandom"));
  for (const statement of statements) for (const action of [statement["Action"]].flat()) assert.doesNotMatch(action, /\*|dynamodb:(Scan|Delete(Table|Backup)|Create)/u);
});

test("every Lambda keeps its logs for 30 days", () => {
  const t = stack("prod");
  const groups = resources(t, "AWS::Logs::LogGroup");
  assert.equal(groups.length, resources(t, "AWS::Lambda::Function").length);
  for (const group of groups) assert.equal(group["Properties"].RetentionInDays, 30);
});

test("the outputs name the API, the pool, the client and the Hosted UI", () => {
  const outputs = Object.keys(stack("dev").toJSON().Outputs as Props);
  for (const name of ["ApiUrl", "UserPoolId", "UserPoolClientId", "HostedUiDomain"]) assert.ok(outputs.includes(name), name);
});

test("the turn service is part of the stack, on its table", () => {
  const t = stack("dev");
  const turn = resources(t, "AWS::Lambda::Function").find((f) => f["Properties"].Description?.startsWith("Resolves turns"))!;
  assert.equal(JSON.stringify(turn["Properties"].Environment.Variables.TABLE_NAME).includes("Games"), true);
});

test("dev roles carry the permissions boundary, and the boundary and execution policy cover this stack", () => {
  const t = stack("dev");
  const roles = resources(t, "AWS::IAM::Role");
  assert.ok(roles.length >= 4);
  for (const role of roles) assert.equal(role["Properties"].PermissionsBoundary, "arn:aws:iam::756988898359:policy/spanish-diplomacy-dev-boundary");
  const read = (file: string): { Statement: { Sid: string; Action: string | string[]; Resource: string | string[] }[] } => JSON.parse(readFileSync(new URL(`../bootstrap/${file}`, import.meta.url), "utf8")) as never;
  const boundary = read("dev-boundary-policy.json").Statement.flatMap((s) => [s.Action].flat());
  for (const action of ["dynamodb:BatchWriteItem", "dynamodb:GetRecords", "dynamodb:GetShardIterator", "dynamodb:DescribeStream", "kms:GenerateRandom"]) assert.ok(boundary.includes(action), action);
  const exec = read("dev-cfn-exec-data-policy.json");
  const actions = exec.Statement.flatMap((s) => [s.Action].flat());
  for (const action of ["dynamodb:CreateTable", "dynamodb:UpdateTimeToLive", "cognito-idp:CreateUserPool", "cognito-idp:CreateIdentityProvider", "apigateway:POST", "lambda:CreateEventSourceMapping", "secretsmanager:GetSecretValue"]) assert.ok(actions.includes(action), action);
  assert.equal(actions.some((a) => a === "cognito-idp:*"), false);
  const secret = exec.Statement.find((s) => s.Sid === "ReadDevGoogleSecret")!;
  assert.match(String(secret.Resource), /secret:spanish-diplomacy\/dev\/cognito-google-client-secret-\*$/u);
  // IAM refuses a managed policy over 6144 characters (whitespace not counted); each of the two stays well under.
  for (const file of ["dev-cfn-exec-policy.json", "dev-cfn-exec-data-policy.json"]) {
    const size = JSON.stringify(JSON.parse(readFileSync(new URL(`../bootstrap/${file}`, import.meta.url), "utf8"))).length;
    assert.ok(size <= 5400, `${file} is ${String(size)} characters`);
  }
});

test("the allow-list function refuses anyone not listed, in any case, and anyone unverified", async () => {
  const run = createHandler(["Player@Example.com", " friend@example.com "]);
  const event = (email: unknown, verified: unknown = "true"): { request: { userAttributes: Record<string, unknown> } } => ({ request: { userAttributes: { email, email_verified: verified } } });
  const ok = event("PLAYER@example.com");
  assert.equal(await run(ok), ok);
  assert.ok(await run(event("friend@example.com", true)));
  for (const bad of [event("stranger@example.com"), event(""), event(undefined), event("player@example.com", "false"), event("player@example.com", false), event("player@example.com", null), { request: { userAttributes: { email: "player@example.com" } } }, { request: {} }, {}]) {
    await assert.rejects(run(bad as never), /not on the list/u);
  }
  await assert.rejects(createHandler([])(event("player@example.com")), /not on the list/u);
  await assert.rejects(createHandler([""])(event("")), /not on the list/u);
});

// A snapshot of each stage's API template, with the bundle hashes (which move with every source change) masked.
for (const stage of ["dev", "prod"] as const) {
  test(`the ${stage} game API template is the snapshot`, () => {
    const mask = (text: string): string => text.replaceAll(/[0-9a-f]{64}\.zip/gu, "<bundle>.zip");
    const actual = JSON.parse(mask(JSON.stringify(stack(stage).toJSON()))) as unknown;
    const file = new URL(`./snapshots/${stage}-game-api.json`, import.meta.url);
    if (!existsSync(file) || process.env["UPDATE_SNAPSHOTS"] === "1") writeFileSync(file, `${JSON.stringify(actual, null, 2)}\n`);
    assert.deepEqual(actual, JSON.parse(readFileSync(file, "utf8")));
  });
}

test("Cognito in dev is allowed only on pools tagged stage=dev, and the stack's pool carries that tag", () => {
  const data = JSON.parse(readFileSync(new URL("../bootstrap/dev-cfn-exec-data-policy.json", import.meta.url), "utf8")) as { Statement: { Sid: string; Resource: string | string[]; Condition?: Record<string, Record<string, string>> }[] };
  const create = data.Statement.find((s) => s.Sid === "DevCognitoCreate")!;
  assert.deepEqual(create.Condition, { StringEquals: { "aws:RequestTag/stage": "dev" } });
  const manage = data.Statement.find((s) => s.Sid === "DevCognitoManage")!;
  assert.deepEqual(manage.Condition, { StringEquals: { "aws:ResourceTag/stage": "dev" } });
  assert.match(String(manage.Resource), /:userpool\/\*$/u);
  const tags = resources(stack("dev"), "AWS::Cognito::UserPool")[0]!["Properties"].UserPoolTags;
  assert.equal(tags.stage, "dev");
});

test("sign-in return pages: only https for the site, plain http only for localhost; CORS also answers 127.0.0.1 in dev", () => {
  const client = resources(stack("dev"), "AWS::Cognito::UserPoolClient")[0]!["Properties"];
  for (const list of [client.CallbackURLs, client.LogoutURLs] as string[][]) {
    assert.ok(list.includes("http://localhost:5173/"));
    for (const url of list) assert.ok(url.startsWith("https://") || url.startsWith("http://localhost:"), url);
  }
  for (const url of resources(stack("prod"), "AWS::Cognito::UserPoolClient")[0]!["Properties"].CallbackURLs as string[]) assert.ok(url.startsWith("https://"), url);
});

test("the dev execution policy cannot touch another stage's API or functions", () => {
  const data = JSON.parse(readFileSync(new URL("../bootstrap/dev-cfn-exec-data-policy.json", import.meta.url), "utf8")) as { Statement: { Sid: string; Action: string | string[]; Resource: string | string[]; Condition?: Record<string, Record<string, string>> }[] };
  const sid = (name: string) => data.Statement.find((st) => st.Sid === name)!;
  assert.deepEqual(sid("DevHttpApiCreate").Condition, { StringEquals: { "aws:RequestTag/stage": "dev" } });
  assert.deepEqual(sid("DevHttpApis").Condition, { StringEquals: { "aws:ResourceTag/stage": "dev" } });
  assert.deepEqual(sid("DevEventSourceMappings").Condition, { ArnLike: { "lambda:FunctionArn": "arn:aws:lambda:us-east-1:756988898359:function:SpanishDiplomacyDev*" } });
  // No statement that touches API Gateway or event source mappings may be without a condition.
  for (const st of data.Statement.filter((x) => [x.Action].flat().some((a) => a.startsWith("apigateway:") || a.includes("EventSourceMapping")))) assert.ok(st.Condition !== undefined, st.Sid);
  const apiTags = resources(stack("dev"), "AWS::ApiGatewayV2::Api")[0]!["Properties"].Tags;
  assert.equal(apiTags.stage, "dev");
});

test("production's table is recoverable and protected; dev's is disposable", () => {
  const prod = resources(stack("prod"), "AWS::DynamoDB::Table")[0]!["Properties"];
  assert.deepEqual(prod.PointInTimeRecoverySpecification, { PointInTimeRecoveryEnabled: true });
  assert.equal(prod.DeletionProtectionEnabled, true);
  const dev = resources(stack("dev"), "AWS::DynamoDB::Table")[0]!["Properties"];
  assert.equal(dev.PointInTimeRecoverySpecification, undefined);
  assert.equal(dev.DeletionProtectionEnabled, undefined);
});

test("push: both the game Lambda (StopSeat can resolve a turn) and the turn Lambda name the key secret and may read exactly that one", () => {
  for (const stage of ["dev", "prod"] as const) {
    const t = stack(stage);
    const functions = resources(t, "AWS::Lambda::Function").filter((f) => f["Properties"].Environment?.Variables?.VAPID_SECRET_ID !== undefined);
    assert.equal(functions.length, 2, "the game Lambda and the turn Lambda");
    for (const fn of functions) {
      assert.equal(fn["Properties"].Environment.Variables.VAPID_SECRET_ID, `spanish-diplomacy/${stage}/vapid-private-key`);
      assert.match(String(fn["Properties"].Environment.Variables.VAPID_SUBJECT), /^https:\/\//u);
    }
    const reads = resources(t, "AWS::IAM::Policy").flatMap((p) => p["Properties"].PolicyDocument.Statement as { Action: string | string[]; Resource: unknown }[]).filter((s) => [s.Action].flat().includes("secretsmanager:GetSecretValue"));
    assert.equal(reads.length, 2);
    for (const read of reads) assert.match(JSON.stringify(read.Resource), new RegExp(`:secret:spanish-diplomacy/${stage}/vapid-private-key-\\?\\?\\?\\?\\?\\?"`, "u"));
  }
});

test("the stream mapping and the stack carry no tags, so the deploy never calls lambda:TagResource; the table keeps its own", () => {
  for (const stage of ["dev", "prod"] as const) {
    const t = stack(stage);
    const mappings = resources(t, "AWS::Lambda::EventSourceMapping");
    assert.equal(mappings.length, 1);
    assert.equal(mappings[0]!["Properties"].Tags, undefined);
    assert.ok((resources(t, "AWS::DynamoDB::Table")[0]!["Properties"].Tags as unknown[]).length > 0);
    const app = buildApp(stage, params);
    const id = stage === "dev" ? "SpanishDiplomacyDevGameApi" : "SpanishDiplomacyGameApi";
    const assembly = app.synth();
    assert.deepEqual(assembly.getStackByName(id).tags, {});
  }
});
