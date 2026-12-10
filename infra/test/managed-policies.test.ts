import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { Template } from "aws-cdk-lib/assertions";
import { buildApp } from "../lib/app.ts";
import { stages } from "../lib/config.ts";
import { applyCommand, policyDrift, type Aws } from "../scripts/check-managed-policies.ts";
import { check, type PolicyDocument, type Statement } from "./policy-coverage.ts";
import { testParams } from "./support.ts";

const file = (name: string): unknown =>
  JSON.parse(readFileSync(new URL(`../bootstrap/${name}`, import.meta.url), "utf8"));

/** A fake AWS CLI holding each policy's live default document. */
function fakeAws(live: Record<string, unknown>): { aws: Aws; calls: string[][] } {
  const calls: string[][] = [];
  const aws: Aws = (args) => {
    calls.push([...args]);
    const name = args[args.indexOf("--policy-arn") + 1]!.split("/").pop()!;
    return args[1] === "get-policy"
      ? { Policy: { DefaultVersionId: "v7" } }
      : { PolicyVersion: { Document: live[name] } };
  };
  return { aws, calls };
}
const dev = stages.dev.managedPolicies;
const allLive = (): Record<string, unknown> => Object.fromEntries(dev.map((p) => [p.name, file(p.file)]));

test("dev checks its boundary and both execution policies; prod has none to check", () => {
  assert.deepEqual(
    dev.map((p) => p.file),
    ["dev-boundary-policy.json", "dev-cfn-exec-policy.json", "dev-cfn-exec-data-policy.json"]
  );
  assert.deepEqual(stages.prod.managedPolicies, []);
});

test("live versions that match the files pass, read through the default version", () => {
  const { aws, calls } = fakeAws(allLive());
  assert.deepEqual(policyDrift(dev, aws), []);
  assert.ok(calls.some((c) => c.includes("get-policy-version") && c.includes("v7")));
});

test("a live version that differs names the policy and the command that applies the file", () => {
  const live = allLive();
  const stale = file("dev-cfn-exec-data-policy.json") as { Statement: unknown[] };
  live["spanish-diplomacy-dev-cfn-exec-data"] = { ...stale, Statement: stale.Statement.slice(1) };
  const problems = policyDrift(dev, fakeAws(live).aws);
  assert.equal(problems.length, 1);
  assert.match(problems[0]!, /spanish-diplomacy-dev-cfn-exec-data \(live v7\)/u);
  assert.ok(problems[0]!.includes(applyCommand(dev[2]!)));
  assert.match(
    applyCommand(dev[2]!),
    /--set-as-default .*policy\/spanish-diplomacy-dev-cfn-exec-data .*file:\/\/infra\/bootstrap\/dev-cfn-exec-data-policy.json$/u
  );
});

test("a URL-encoded document from the CLI is decoded before comparing", () => {
  const live = allLive();
  live["spanish-diplomacy-dev-boundary"] = encodeURIComponent(JSON.stringify(file("dev-boundary-policy.json")));
  assert.deepEqual(policyDrift(dev, fakeAws(live).aws), []);
});

test("the dev deploy role may read exactly those policies; prod's role gets no such grant", () => {
  const role = (stage: "dev" | "prod"): string =>
    JSON.stringify(
      Template.fromStack(
        buildApp(stage, testParams).node.findChild(
          stage === "dev" ? "SpanishDiplomacyDevGithubDeploy" : "SpanishDiplomacyGithubDeploy"
        ) as never
      ).findResources("AWS::IAM::Policy")
    );
  const grant = JSON.parse(role("dev")) as Record<
    string,
    { Properties: { PolicyDocument: { Statement: { Sid?: string; Action: unknown; Resource: unknown }[] } } }
  >;
  const read = Object.values(grant)
    .flatMap((p) => p.Properties.PolicyDocument.Statement)
    .find((s) => s.Sid === "ReadManagedPolicies")!;
  assert.deepEqual(read.Action, ["iam:GetPolicy", "iam:GetPolicyVersion"]);
  assert.deepEqual(
    read.Resource,
    dev.map((p) => `arn:aws:iam::756988898359:policy/${p.name}`)
  );
  assert.equal(role("prod").includes("iam:GetPolicy"), false);
});

test("the dev boundary, which caps the deploy role too, lets it do everything its own policy grants", () => {
  const template = Template.fromStack(
    buildApp("dev", testParams).node.findChild("SpanishDiplomacyDevGithubDeploy") as never
  ).toJSON() as { Resources: Record<string, { Type: string; Properties: { PolicyDocument?: PolicyDocument } }> };
  const statements: Statement[] = Object.values(template.Resources)
    .filter((r) => r.Type === "AWS::IAM::Policy")
    .flatMap((r) => r.Properties.PolicyDocument?.Statement ?? []);
  const needs = statements.flatMap((st) =>
    [st.Action]
      .flat()
      .flatMap((action) =>
        [st.Resource].flat().map((resource) => ({ action, resource: String(resource), why: st.Sid ?? "deploy role" }))
      )
  );
  assert.ok(needs.some((n) => n.action === "iam:GetPolicyVersion"));
  const boundary = file("dev-boundary-policy.json") as PolicyDocument;
  assert.deepEqual(check([boundary], needs).gaps, []);
});
