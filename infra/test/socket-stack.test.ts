import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { Template } from "aws-cdk-lib/assertions";
import { buildApp } from "../lib/app.ts";
import type { DeployParams, StageName } from "../lib/config.ts";
import { connectThrottle, socketThrottle } from "../lib/socket-stack.ts";
import { buildSync } from "esbuild";
import { lambdaExternals } from "../lib/game-lambda.ts";

const params: DeployParams = {
  devAllowedEmails: ["gate@example.com"],
  devGoogleClientId: "gate.apps.googleusercontent.com",
  devGatePublicKey: "-----BEGIN PUBLIC KEY-----\nabc\n-----END PUBLIC KEY-----",
  apiAllowedEmails: ["player@example.com"],
  apiGoogleClientId: "api-client.apps.googleusercontent.com",
  alarmEmail: undefined
};
type Props = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const templates = new Map<StageName, Template>();
const stack = (stage: StageName): Template => {
  let template = templates.get(stage);
  if (template === undefined) {
    const app = buildApp(stage, params);
    template = Template.fromStack(
      app.node.findChild(stage === "dev" ? "SpanishDiplomacyDevGameApi" : "SpanishDiplomacyGameApi") as never
    );
    templates.set(stage, template);
  }
  return template;
};
const all = (t: Template, type: string): Props[] => Object.values(t.findResources(type)) as Props[];
const read = (file: string): { Statement: { Sid: string; Action: string | string[]; Resource: string | string[] }[] } =>
  JSON.parse(readFileSync(new URL(`../bootstrap/${file}`, import.meta.url), "utf8"));

for (const stage of ["dev", "prod"] as const) {
  test(`${stage}: a WebSocket API with the three routes, the token checked only on $connect, named after the stage`, () => {
    const t = stack(stage);
    t.resourceCountIs("AWS::ApiGatewayV2::Api", 2);
    t.hasResourceProperties("AWS::ApiGatewayV2::Api", {
      ProtocolType: "WEBSOCKET",
      RouteSelectionExpression: "$request.body.action"
    });
    const routes = Object.fromEntries(
      all(t, "AWS::ApiGatewayV2::Route")
        .filter((r) => r["Properties"].RouteKey.startsWith("$"))
        .map((r) => [r["Properties"].RouteKey, r["Properties"]])
    );
    assert.deepEqual(Object.keys(routes).sort(), ["$connect", "$default", "$disconnect"]);
    assert.equal(routes["$connect"].AuthorizationType, "CUSTOM");
    assert.equal(routes["$default"].AuthorizationType, "NONE");
    assert.equal(routes["$disconnect"].AuthorizationType, "NONE");
    t.hasResourceProperties("AWS::ApiGatewayV2::Authorizer", {
      AuthorizerType: "REQUEST",
      IdentitySource: ["route.request.querystring.token"]
    });
    t.hasResourceProperties("AWS::ApiGatewayV2::Stage", {
      StageName: stage,
      AutoDeploy: true,
      DefaultRouteSettings: {
        ThrottlingBurstLimit: socketThrottle.burstLimit,
        ThrottlingRateLimit: socketThrottle.rateLimit
      }
    });
  });

  test(`${stage}: $connect is throttled at 2 a second (burst 5); other routes keep the stage setting; nothing is logged or traced`, () => {
    const wsStage = all(stack(stage), "AWS::ApiGatewayV2::Stage").find((s) =>
      JSON.stringify(s["Properties"].ApiId).includes("SocketApi")
    )!;
    assert.deepEqual(wsStage["Properties"].RouteSettings, {
      $connect: { ThrottlingBurstLimit: 5, ThrottlingRateLimit: 2 }
    });
    // The settings name $connect, so CloudFormation must create the routes before the stage.
    const resources = stack(stage).toJSON()["Resources"] as Record<
      string,
      { Type: string; Properties: { RouteKey?: string } }
    >;
    const connect = Object.keys(resources).find(
      (id) => resources[id]!.Type === "AWS::ApiGatewayV2::Route" && resources[id]!.Properties.RouteKey === "$connect"
    )!;
    assert.ok((wsStage["DependsOn"] as string[] | undefined)?.includes(connect), "the stage waits for $connect");
    assert.deepEqual(connectThrottle, { burstLimit: 5, rateLimit: 2 });
    assert.deepEqual(wsStage["Properties"].DefaultRouteSettings, {
      ThrottlingBurstLimit: socketThrottle.burstLimit,
      ThrottlingRateLimit: socketThrottle.rateLimit
    });
    // The token travels in the query string: no execution logs or data trace, on the stage or any route.
    const settings = JSON.stringify([wsStage["Properties"].DefaultRouteSettings, wsStage["Properties"].RouteSettings]);
    assert.ok(!/LoggingLevel|DataTraceEnabled/u.test(settings), settings);
    assert.equal(wsStage["Properties"].AccessLogSettings, undefined);
  });

  test(`${stage}: the stack outputs SocketUrl, a wss URL ending in the stage`, () => {
    const output = stack(stage).toJSON().Outputs.SocketUrl as { Value: unknown };
    const text = JSON.stringify(output.Value);
    assert.match(text, /wss:\/\//u);
    assert.ok(text.includes(`/${stage}`), text);
  });

  test(`${stage}: no access log on the WebSocket stage (the URL carries a token), and every socket Lambda keeps 30 days of logs`, () => {
    const t = stack(stage);
    const wsStage = all(t, "AWS::ApiGatewayV2::Stage").find(
      (s) =>
        s["Properties"].StageName === stage &&
        s["Properties"].DefaultRouteSettings?.ThrottlingBurstLimit === socketThrottle.burstLimit &&
        JSON.stringify(s["Properties"].ApiId).includes("SocketApi")
    )!;
    assert.equal(wsStage["Properties"].AccessLogSettings, undefined);
    for (const name of ["SocketAuthorizerLogs", "SocketHandlerLogs"]) {
      const group = Object.entries(t.findResources("AWS::Logs::LogGroup")).find(([id]) => id.startsWith(name))!;
      assert.equal((group[1] as Props)["Properties"].RetentionInDays, 30, name);
    }
  });

  test(`${stage}: ManageConnections only on this API's connections, for the socket, game, turn and worker Lambdas`, () => {
    const t = stack(stage);
    const grants = all(t, "AWS::IAM::Policy").flatMap((p) =>
      (p["Properties"].PolicyDocument.Statement as Props[]).filter((st) =>
        JSON.stringify(st.Action).includes("execute-api")
      )
    );
    assert.equal(grants.length, 4);
    for (const grant of grants) {
      assert.equal(grant.Action, "execute-api:ManageConnections");
      const resource = JSON.stringify(grant.Resource);
      assert.ok(resource.includes("SocketApi") && resource.includes("/POST/@connections/*"), resource);
      assert.ok(resource.includes(`/${stage}/POST/@connections/*`), resource);
    }
    // Nothing else may call the gateway's management API.
    assert.equal(JSON.stringify(t.toJSON().Resources).split("execute-api:ManageConnections").length - 1, 4);
  });

  test(`${stage}: the game, turn and worker Lambdas learn the push endpoint; the socket Lambdas read only the table`, () => {
    const t = stack(stage);
    const functions = all(t, "AWS::Lambda::Function");
    const withEndpoint = functions.filter((f) => f["Properties"].Environment?.Variables?.SOCKET_ENDPOINT !== undefined);
    assert.equal(withEndpoint.length, 3);
    for (const fn of withEndpoint)
      assert.match(JSON.stringify(fn["Properties"].Environment.Variables.SOCKET_ENDPOINT), /execute-api/u);
    const authorizer = functions.find((f) => f["Properties"].Description?.startsWith("Checks the Cognito token"))!;
    assert.deepEqual(Object.keys(authorizer["Properties"].Environment.Variables).sort(), [
      "CLIENT_ID",
      "LOG_LEVEL",
      "STAGE",
      "USER_POOL_ID"
    ]);
    assert.ok(!JSON.stringify(authorizer).includes("dynamodb"));
    const handlerRole = all(t, "AWS::IAM::Policy").find((p) =>
      JSON.stringify(p["Properties"].Roles).includes("SocketHandlerServiceRole")
    )!;
    const actions = (handlerRole["Properties"].PolicyDocument.Statement as Props[]).flatMap((st) => [st.Action].flat());
    assert.deepEqual(actions.filter((a: string) => a.startsWith("dynamodb:")).sort(), [
      "dynamodb:DeleteItem",
      "dynamodb:GetItem",
      "dynamodb:PutItem",
      "dynamodb:Query"
    ]);
  });
}

test("dev: every socket resource is named under the stack, so the dev policies' name patterns cover it", () => {
  const t = stack("dev");
  // Functions and log groups get CloudFormation's own names, which start with the stack name, SpanishDiplomacyDevGameApi.
  for (const fn of all(t, "AWS::Lambda::Function")) assert.equal(fn["Properties"].FunctionName, undefined);
  for (const role of all(t, "AWS::IAM::Role"))
    assert.equal(
      role["Properties"].PermissionsBoundary,
      "arn:aws:iam::756988898359:policy/spanish-diplomacy-dev-boundary"
    );
});

test("the dev boundary lets roles push to dev connections only, and the policies stay under the size limit", () => {
  const boundary = read("dev-boundary-policy.json");
  const push = boundary.Statement.find((st) => st.Sid === "SocketPush")!;
  assert.equal(push.Action, "execute-api:ManageConnections");
  assert.equal(push.Resource, "arn:aws:execute-api:us-east-1:756988898359:*/dev/POST/@connections/*");
  for (const file of ["dev-boundary-policy.json", "dev-cfn-exec-policy.json", "dev-cfn-exec-data-policy.json"]) {
    assert.ok(JSON.stringify(read(file)).length < 6144, file);
  }
  // The execution policy already manages WebSocket APIs: they are API Gateway v2 APIs under /apis, created and managed only with the stage=dev tag, which the stack's WebSocket API carries.
  const data = read("dev-cfn-exec-data-policy.json").Statement;
  assert.ok(data.some((st) => st.Sid === "DevHttpApiCreate") && data.some((st) => st.Sid === "DevHttpApis"));
  for (const api of all(stack("dev"), "AWS::ApiGatewayV2::Api")) assert.equal(api["Properties"].Tags.stage, "dev");
});

test("the Lambdas bundle from the game's own source, and neither the token nor the SDK client is baked in", () => {
  const out = mkdtempSync(join(tmpdir(), "socket-bundle-"));
  for (const file of ["authorizer.ts", "socket.ts"]) {
    const result = buildSync({
      bundle: true,
      entryPoints: [new URL(`../../src/server/lambda/${file}`, import.meta.url).pathname],
      external: [...lambdaExternals],
      format: "cjs",
      logLevel: "silent",
      metafile: true,
      minify: true,
      outfile: `${out}/${file}.js`,
      platform: "node",
      target: "node22"
    });
    assert.equal(result.errors.length, 0);
    for (const input of Object.keys(result.metafile.inputs)) assert.ok(!input.includes("infra/node_modules"), input);
    assert.match(readFileSync(`${out}/${file}.js`, "utf8"), /handler/);
  }
  rmSync(out, { force: true, recursive: true });
});
