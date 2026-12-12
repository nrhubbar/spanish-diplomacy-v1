import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { App } from "aws-cdk-lib";
import { parse } from "yaml";
import { Match, Template } from "aws-cdk-lib/assertions";
import { buildApp, selectionFromEnv } from "../lib/app.ts";
import { gateParameterNames, managedPolicyArn, paramsFromEnv, stages, type DeployParams } from "../lib/config.ts";

const params: DeployParams = {
  devAllowedEmails: ["friend@example.com"],
  devGoogleClientId: "client.apps.googleusercontent.com",
  devGatePublicKey: "-----BEGIN PUBLIC KEY-----\nabc\n-----END PUBLIC KEY-----",
  apiAllowedEmails: ["friend@example.com"],
  apiGoogleClientId: "api-client.apps.googleusercontent.com",
  alarmEmail: undefined
};
const template = (app: App, id: string): Template => Template.fromStack(app.node.findChild(id) as never);
const stackIds = (app: App): string[] =>
  app.node.children
    .filter((c) => "templateOptions" in c)
    .map((c) => c.node.id)
    .sort();
const tokenSub = (t: Template): Record<string, Record<string, string>> => {
  const role = Object.values(t.findResources("AWS::IAM::Role"))[0] as {
    Properties: { AssumeRolePolicyDocument: { Statement: { Condition: Record<string, Record<string, string>> }[] } };
  };
  return role.Properties.AssumeRolePolicyDocument.Statement[0]!.Condition;
};

test("prod site template matches its reviewed snapshot (rewrite the file when a change is intended)", () => {
  const golden: unknown = JSON.parse(readFileSync(new URL("./snapshots/prod-site.json", import.meta.url), "utf8"));
  assert.deepEqual(
    JSON.parse(JSON.stringify(template(buildApp("prod", params), "SpanishDiplomacySite").toJSON())),
    golden
  );
});

test("prod keeps its stack names and has no dev stacks", () => {
  assert.deepEqual(stackIds(buildApp("prod", params)), [
    "SpanishDiplomacyGameApi",
    "SpanishDiplomacyGithubDeploy",
    "SpanishDiplomacySite"
  ]);
});

test("dev has its own stacks; all builds both; one stage never builds the other", () => {
  assert.deepEqual(stackIds(buildApp("dev", params)), [
    "SpanishDiplomacyDevGameApi",
    "SpanishDiplomacyDevGithubDeploy",
    "SpanishDiplomacyDevSite"
  ]);
  assert.equal(stackIds(buildApp("all", params)).length, 6);
});

test("prod's deploy role trusts the production environment only; dev's trusts the dev environment only", () => {
  const prod = tokenSub(template(buildApp("prod", params), "SpanishDiplomacyGithubDeploy"));
  assert.deepEqual(prod, {
    StringEquals: {
      "token.actions.githubusercontent.com:aud": "sts.amazonaws.com",
      "token.actions.githubusercontent.com:sub": "repo:nrhubbar/spanish-diplomacy-v1:environment:production"
    }
  });
  const dev = tokenSub(template(buildApp("dev", params), "SpanishDiplomacyDevGithubDeploy"));
  assert.equal(
    dev["StringEquals"]?.["token.actions.githubusercontent.com:sub"],
    "repo:nrhubbar/spanish-diplomacy-v1:environment:dev"
  );
  assert.equal(dev["StringLike"], undefined);
  assert.equal(JSON.stringify([prod, dev]).includes("refs/"), false);
});

test("the dev role may assume only the dev qualifier's bootstrap roles; prod's only prod's", () => {
  const assumed = (stack: string, stage: "dev" | "prod"): string[] => {
    const t = template(buildApp(stage, params), stack);
    const policies = Object.values(t.findResources("AWS::IAM::Policy")) as {
      Properties: { PolicyDocument: { Statement: { Sid?: string; Resource: string | string[] }[] } };
    }[];
    return policies
      .flatMap((p) => p.Properties.PolicyDocument.Statement)
      .filter((st) => st.Sid === "AssumeCdkBootstrapRoles")
      .flatMap((st) => [st.Resource].flat());
  };
  const dev = assumed("SpanishDiplomacyDevGithubDeploy", "dev");
  assert.deepEqual(dev, ["arn:aws:iam::756988898359:role/cdk-sddev-*-role-756988898359-us-east-1"]);
  assert.equal(JSON.stringify(dev).includes("hnb659fds"), false);
  assert.deepEqual(assumed("SpanishDiplomacyGithubDeploy", "prod"), [
    "arn:aws:iam::756988898359:role/cdk-hnb659fds-*-role-756988898359-us-east-1"
  ]);
});

test("dev stacks use the dev bootstrap; prod's stay on the default one", () => {
  const dev = JSON.stringify(template(buildApp("dev", params), "SpanishDiplomacyDevSite").toJSON());
  assert.ok(dev.includes("/cdk-bootstrap/sddev/version"));
  assert.equal(dev.includes("hnb659fds"), false);
  assert.ok(
    JSON.stringify(template(buildApp("prod", params), "SpanishDiplomacySite").toJSON()).includes(
      "/cdk-bootstrap/hnb659fds/version"
    )
  );
});

test("the gate function may read exactly the SSM parameters it is told to read", () => {
  const t = template(buildApp("dev", params), "SpanishDiplomacyDevSite");
  const names = Object.values(gateParameterNames);
  const [fn] = Object.values(t.findResources("AWS::Lambda::Function")) as {
    Properties: { Environment: { Variables: Record<string, string> } };
  }[];
  const env = fn!.Properties.Environment.Variables;
  assert.deepEqual([env["GOOGLE_SECRET_PARAM"], env["COOKIE_KEY_PARAM"]].sort(), [...names].sort());
  const resources = JSON.stringify(Object.values(t.findResources("AWS::IAM::Policy")));
  assert.ok(resources.includes('"ssm:GetParameter"'));
  for (const name of names) assert.ok(resources.includes(`:parameter${name}`), name);
});

test("each stage's site grants publishing to its own role only", () => {
  const dev = JSON.stringify(template(buildApp("dev", params), "SpanishDiplomacyDevSite").toJSON());
  assert.ok(dev.includes("spanish-diplomacy-dev-github-deploy"));
  assert.equal(dev.includes('"spanish-diplomacy-github-deploy"'), false);
});

test("dev serves dev.spanish-diplomacy.nicholas-hubbard.com and is not publicly loadable", () => {
  const t = template(buildApp("dev", params), "SpanishDiplomacyDevSite");
  t.hasResourceProperties("AWS::CertificateManager::Certificate", {
    DomainName: "dev.spanish-diplomacy.nicholas-hubbard.com"
  });
  t.hasResourceProperties("AWS::Route53::RecordSet", { Name: "dev.spanish-diplomacy.nicholas-hubbard.com." });
  const [dist] = Object.values(t.findResources("AWS::CloudFront::Distribution")) as {
    Properties: { DistributionConfig: Record<string, unknown> };
  }[];
  const cfg = dist!.Properties.DistributionConfig as {
    Aliases: string[];
    DefaultCacheBehavior: { TrustedKeyGroups?: unknown[] };
    CacheBehaviors: { PathPattern: string; TrustedKeyGroups?: unknown[] }[];
    CustomErrorResponses: { ErrorCode: number; ResponsePagePath: string }[];
  };
  assert.deepEqual(cfg.Aliases, ["dev.spanish-diplomacy.nicholas-hubbard.com"]);
  assert.equal(cfg.DefaultCacheBehavior.TrustedKeyGroups?.length, 1); // every site request needs a signed cookie
  // The sign-in is the only public path; /config.json is behind the gate like the rest of the site.
  assert.deepEqual(
    cfg.CacheBehaviors.filter((b) => b.TrustedKeyGroups === undefined).map((b) => b.PathPattern),
    ["/_auth/*"]
  );
  assert.deepEqual(
    cfg.CustomErrorResponses.map((e) => [e.ErrorCode, e.ResponsePagePath]),
    [[403, "/_auth/signin"]]
  );
  t.hasResourceProperties("AWS::Lambda::Url", { AuthType: "AWS_IAM" });
});

test("the allow-list reaches the gate function from the deploy parameters, not from source", () => {
  const t = template(buildApp("dev", params), "SpanishDiplomacyDevSite");
  t.hasResourceProperties("AWS::Lambda::Function", {
    Environment: { Variables: { ALLOWED_EMAILS: "friend@example.com", GOOGLE_CLIENT_ID: params.devGoogleClientId } }
  });
  const empty = Template.fromStack(
    buildApp("dev", { ...params, devAllowedEmails: [] }).node.findChild("SpanishDiplomacyDevSite") as never
  );
  empty.hasResourceProperties("AWS::Lambda::Function", { Environment: { Variables: { ALLOWED_EMAILS: "" } } });
});

test("alarm stacks exist only when ALARM_EMAIL is set", () => {
  assert.equal(
    stackIds(buildApp("all", params)).some((id) => id.endsWith("Alerts")),
    false
  );
  const app = buildApp("all", { ...params, alarmEmail: "me@example.com" });
  assert.deepEqual(
    stackIds(app).filter((id) => id.endsWith("Alerts")),
    ["SpanishDiplomacyAlerts", "SpanishDiplomacyDevAlerts"]
  );
  template(app, "SpanishDiplomacyDevAlerts").hasResourceProperties("AWS::SNS::Subscription", {
    Endpoint: "me@example.com",
    Protocol: "email"
  });
});

test("deploy parameters come from the environment", () => {
  const p = paramsFromEnv({ DEV_GATE_ALLOWED_EMAILS: " A@x.com, b@x.com,,", ALARM_EMAIL: " " });
  assert.deepEqual(p.devAllowedEmails, ["a@x.com", "b@x.com"]);
  assert.equal(p.alarmEmail, undefined);
  assert.deepEqual(paramsFromEnv({}).devAllowedEmails, []);
  assert.equal(paramsFromEnv({ DEV_GATE_PUBLIC_KEY: "a\\nb" }).devGatePublicKey, "a\nb");
});

test("STAGE selection rejects unknown stages", () => {
  assert.equal(selectionFromEnv(undefined), "all");
  assert.equal(selectionFromEnv("dev"), "dev");
  assert.throws(() => selectionFromEnv("staging"));
});

const boundaryArn = "arn:aws:iam::756988898359:policy/spanish-diplomacy-dev-boundary";
type Statement = {
  Sid: string;
  Effect: string;
  Action: string | string[];
  Resource: string | string[];
  Condition?: Record<string, Record<string, unknown>>;
};
const readPolicy = (file: string): { Statement: Statement[] } =>
  JSON.parse(readFileSync(new URL(`../bootstrap/${file}`, import.meta.url), "utf8")) as { Statement: Statement[] };
const sid = (policy: { Statement: Statement[] }, name: string): Statement =>
  policy.Statement.find((st) => st.Sid === name)!;

test("every IAM role in the dev templates carries the permissions boundary; prod's roles do not", () => {
  const app = buildApp("all", { ...params, alarmEmail: "me@example.com" });
  let roles = 0;
  for (const id of [
    "SpanishDiplomacyDevGithubDeploy",
    "SpanishDiplomacyDevSite",
    "SpanishDiplomacyDevAlerts",
    "SpanishDiplomacyDevGameApi"
  ]) {
    for (const role of Object.values(template(app, id).findResources("AWS::IAM::Role")) as {
      Properties: { PermissionsBoundary?: string };
    }[]) {
      assert.equal(role.Properties.PermissionsBoundary, boundaryArn, id);
      roles++;
    }
  }
  // The deploy role and the gate function's role, then the game API's nine: allow-list, game, purge, turn, the
  // socket's authorizer and handler, and the job path's worker, pipe and state machine.
  assert.equal(roles, 2 + 9);
  assert.equal(
    JSON.stringify(template(app, "SpanishDiplomacyGithubDeploy").toJSON()).includes("PermissionsBoundary"),
    false
  );
});

test("the pipeline can leave the dev deploy-role stack out; the dev role stack needs no bootstrap role", () => {
  assert.deepEqual(stackIds(buildApp("dev", params, new App(), { includeDeployRoleStack: false })), [
    "SpanishDiplomacyDevGameApi",
    "SpanishDiplomacyDevSite"
  ]);
  assert.equal(
    JSON.stringify(template(buildApp("dev", params), "SpanishDiplomacyDevGithubDeploy").toJSON()).includes(
      "BootstrapVersion"
    ),
    false
  );
});

test("the dev CloudFormation execution policy: boundary required, attach list explicit, deploy role and boundary untouchable", () => {
  const policy = readPolicy("dev-cfn-exec-policy.json");
  const write = sid(policy, "DevRolesWriteOnlyWithBoundary");
  assert.deepEqual([write.Action].flat().sort(), ["iam:CreateRole", "iam:PutRolePolicy", "iam:UpdateAssumeRolePolicy"]);
  assert.deepEqual(write.Condition, { StringEquals: { "iam:PermissionsBoundary": boundaryArn } });
  const attach = sid(policy, "AttachOnlyListedPoliciesWithBoundary");
  assert.equal(attach.Condition?.["StringEquals"]?.["iam:PermissionsBoundary"], boundaryArn);
  assert.deepEqual(attach.Condition?.["ArnEquals"], {
    "iam:PolicyARN": ["arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole"]
  });
  // No other statement may allow these four actions without the boundary condition.
  for (const st of policy.Statement.filter((x) => x.Effect === "Allow")) {
    const actions = [st.Action].flat();
    if (
      actions.some((a) =>
        [
          "iam:CreateRole",
          "iam:PutRolePolicy",
          "iam:AttachRolePolicy",
          "iam:UpdateAssumeRolePolicy",
          "iam:*",
          "*"
        ].includes(a)
      )
    ) {
      assert.equal(st.Condition?.["StringEquals"]?.["iam:PermissionsBoundary"], boundaryArn, st.Sid);
    }
  }
  assert.ok([sid(policy, "NeverTouchTheDeployRoleOrBoundary").Action].flat().includes("iam:UpdateAssumeRolePolicy"));
  assert.equal(
    sid(policy, "NeverTouchTheDeployRoleOrBoundary").Resource,
    "arn:aws:iam::756988898359:role/spanish-diplomacy-dev-github-deploy"
  );
  assert.equal(sid(policy, "NeverTouchTheBoundary").Resource, boundaryArn);
  assert.equal(sid(policy, "NeverChangeBoundaries").Effect, "Deny");
  // The one IAM grant outside dev's own roles: RUM's service-linked role, for that service only.
  const rum = sid(policy, "RumServiceLinkedRole");
  assert.equal(rum.Action, "iam:CreateServiceLinkedRole");
  assert.equal(rum.Resource, "arn:aws:iam::756988898359:role/aws-service-role/rum.amazonaws.com/*");
  assert.deepEqual(rum.Condition, { StringEquals: { "iam:AWSServiceName": "rum.amazonaws.com" } });
  for (const st of policy.Statement.filter(
    (x) => x !== rum && x.Effect === "Allow" && [x.Action].flat().some((a) => a.startsWith("iam:"))
  )) {
    for (const resource of [st.Resource].flat())
      assert.match(resource, /role\/(SpanishDiplomacyDev|spanish-diplomacy-dev-)|oidc-provider/, st.Sid);
  }
  assert.equal(JSON.stringify(policy).includes("spanish-diplomacy-github-deploy"), false);
});

test("the dev execution policy lets Lambda read its code and covers the role handlers' reads", () => {
  const policy = readPolicy("dev-cfn-exec-policy.json");
  const assets = sid(policy, "ReadDevAssets");
  assert.deepEqual([assets.Action].flat(), ["s3:GetObject*", "s3:GetBucket*", "s3:List*"]);
  assert.ok([assets.Resource].flat().every((r) => r.includes("cdk-sddev-assets-")));
  const tidy = [sid(policy, "DevRolesReadAndTidy").Action].flat();
  for (const action of [
    "GetRole",
    "ListRolePolicies",
    "ListAttachedRolePolicies",
    "ListInstanceProfilesForRole",
    "UpdateRoleDescription",
    "TagRole",
    "UntagRole",
    "GetRolePolicy",
    "DeleteRolePolicy",
    "DetachRolePolicy",
    "DeleteRole"
  ]) {
    assert.ok(tidy.includes(`iam:${action}`), action);
  }
});

test("the boundary caps what dev roles can ever do", () => {
  const boundary = readPolicy("dev-boundary-policy.json");
  const actions = boundary.Statement.flatMap((st) => [st.Action].flat());
  assert.equal(
    actions.some((a) => a === "*" || a.endsWith(":*")),
    false
  );
  // The one IAM grant: the deploy role reads the three dev policies to compare them with the files before a deploy.
  for (const st of boundary.Statement.filter((x) => [x.Action].flat().some((a) => a.startsWith("iam:")))) {
    assert.deepEqual([st.Action].flat(), ["iam:GetPolicy", "iam:GetPolicyVersion"]);
    assert.deepEqual(
      [st.Resource].flat(),
      stages.dev.managedPolicies.map((p) => managedPolicyArn(p.name))
    );
  }
});

test('the committed sddev bootstrap template scopes CloudFormation writes to dev stacks, never "*"', () => {
  const template = parse(
    readFileSync(new URL("../bootstrap/sddev-bootstrap-template.yaml", import.meta.url), "utf8")
  ) as {
    Resources: Record<
      string,
      { Type: string; Properties: { RoleName?: unknown; Policies?: { PolicyDocument: { Statement: Statement[] } }[] } }
    >;
  };
  const role = template.Resources["DeploymentActionRole"]!;
  const statements = role.Properties.Policies!.flatMap((p) => p.PolicyDocument.Statement);
  const cfn = statements.filter((st) => [st.Action].flat().some((a) => a.startsWith("cloudformation:")));
  assert.ok(cfn.length >= 2);
  for (const st of cfn) {
    const resources = JSON.stringify(st.Resource);
    assert.notEqual(st.Resource, "*", st.Sid);
    assert.ok(!resources.includes('"*"'), st.Sid);
    assert.ok(
      resources.includes("stack/SpanishDiplomacyDev*/*") && resources.includes("stack/CDKToolkit-${Qualifier}/*"),
      st.Sid
    );
  }
  assert.equal(JSON.stringify(template).includes("StackRefactor"), false);
});

test("each stage's site answers /config.json with that stage's API, socket and sign-in, filled in at deploy", () => {
  for (const [stage, id, prefix] of [
    ["prod", "SpanishDiplomacySite", "spanish-diplomacy-prod"],
    ["dev", "SpanishDiplomacyDevSite", "spanish-diplomacy-dev"]
  ] as const) {
    const t = template(buildApp(stage, params), id);
    const code = JSON.stringify(Object.values(t.findResources("AWS::CloudFront::Function")).map((f) => f.Properties));
    for (const key of ["VITE_API_URL", "VITE_SOCKET_URL", "VITE_AUTH_CLIENT_ID"])
      assert.match(code, new RegExp(key, "u"));
    // A bare host: the client adds the scheme.
    assert.match(
      code,
      new RegExp(`"VITE_AUTH_DOMAIN\\\\":\\\\"${prefix}\\.auth\\.us-east-1\\.amazoncognito\\.com`, "u")
    );
    assert.match(code, /Fn::ImportValue/u);
    t.hasResourceProperties("AWS::CloudFront::Distribution", {
      DistributionConfig: { CacheBehaviors: Match.arrayWith([Match.objectLike({ PathPattern: "/config.json" })]) }
    });
  }
});
