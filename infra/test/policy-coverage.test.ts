import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  actionMatches,
  changesTags,
  check,
  handlerNeed,
  needsOf,
  type PolicyDocument,
  type ResourcePermissions,
  type StackTemplate
} from "./policy-coverage.ts";
import { exclusions } from "./policy-exclusions.ts";
import { devDeployment } from "./support.ts";

const readJson = <T>(path: string): T => JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8")) as T;
const permissions = readJson<ResourcePermissions>("./resource-permissions.json");
const policies = [
  readJson<PolicyDocument>("../bootstrap/dev-cfn-exec-policy.json"),
  readJson<PolicyDocument>("../bootstrap/dev-cfn-exec-data-policy.json")
];
const stacks: readonly StackTemplate[] = devDeployment().map((s) => ({
  stackName: s.stackName,
  tags: s.tags,
  template: s.template
}));
const needs = needsOf(stacks, permissions, exclusions);
const describe = (gaps: readonly { action: string; resource?: string; why: string }[]): string =>
  gaps.map((g) => `${g.action} on ${g.resource ?? "any resource"} for ${g.why}`).join("\n");

test("the dev execution policies allow every call CloudFormation makes for the dev stacks", (t) => {
  const result = check(policies, needs);
  assert.equal(result.gaps.length, 0, `missing from bootstrap/dev-cfn-exec*.json:\n${describe(result.gaps)}`);
  t.diagnostic(`allowed only under a condition (not evaluated): ${result.conditional.join("; ")}`);
});

test("it catches each grant a deploy needed: stage tags, stream-mapping tags, stack imports, dashboard tags", () => {
  // The policies as they were before those grants: the same files without the statements that fixed them.
  const fixes = [
    "DevApiTagging",
    "DevApiUntagging",
    "DevEventSourceMappingTagging",
    "DevEventSourceMappingUntagging",
    "ReadEventSourceMappingTags",
    "ReadDevStacksForImports",
    "DevDashboardTagging"
  ];
  const before = policies.map((p) => ({ Statement: p.Statement.filter((s) => !fixes.includes(s.Sid ?? "")) }));
  const gaps = check(before, needs).gaps;
  const found = (action: string, what: RegExp): boolean => gaps.some((g) => g.action === action && what.test(g.why));
  assert.ok(found("apigateway:TagResource", /AWS::ApiGatewayV2::Stage/u), describe(gaps));
  assert.ok(found("lambda:TagResource", /AWS::Lambda::EventSourceMapping/u), describe(gaps));
  assert.ok(found("cloudformation:DescribeStacks", /imports/u), describe(gaps));
  // And the fourth, which this test found before a deploy did: CloudFormation tags the dashboard with the stack's tags.
  assert.ok(found("cloudwatch:TagResource", /AWS::CloudWatch::Dashboard/u), describe(gaps));
  assert.deepEqual([...new Set(gaps.map((g) => g.action))].sort(), [
    "apigateway:TagResource",
    "apigateway:UntagResource",
    "cloudformation:DescribeStacks",
    "cloudwatch:TagResource",
    "cloudwatch:UntagResource",
    "lambda:TagResource",
    "lambda:UntagResource"
  ]);
});

test("the stacks import at least one value, so the import rule is exercised", () => {
  assert.ok(needs.some((n) => n.action === "cloudformation:DescribeStacks"));
});

test("every resource type in the dev stacks has vendored permissions (else run scripts/refresh-resource-permissions.ts)", () => {
  const types = new Set(
    stacks.flatMap((s) =>
      Object.values((s.template as { Resources: Record<string, { Type: string }> }).Resources).map((r) => r.Type)
    )
  );
  for (const type of types) if (type !== "AWS::CDK::Metadata") assert.ok(permissions.types[type], type);
});

test("each exclusion still removes an action the policies do not allow, and none removes tagging or imports", () => {
  for (const exclusion of exclusions) {
    const vendored = permissions.types[exclusion.type];
    assert.ok(vendored, `${exclusion.type} is not vendored`);
    for (const pattern of exclusion.actions) {
      const hits = vendored.actions.filter((a) => actionMatches(pattern, a));
      assert.ok(hits.length > 0, `${exclusion.type}: ${pattern} matches nothing in the schema`);
      const unallowed = hits.filter(
        (action) => check(policies, [handlerNeed(exclusion.type, action, "")]).gaps.length > 0
      );
      assert.ok(unallowed.length > 0, `${exclusion.type}: ${pattern} is allowed now; drop the exclusion`);
      for (const tagging of vendored.tagging.filter(changesTags))
        assert.equal(actionMatches(pattern, tagging), false, `${pattern} would hide ${tagging}`);
      assert.equal(actionMatches(pattern, "cloudformation:DescribeStacks"), false);
    }
  }
});

test("the checker: wildcards, ARNs, denies and conditions", () => {
  const policy: PolicyDocument = {
    Statement: [
      { Effect: "Allow", Action: "lambda:*", Resource: "arn:aws:lambda:*:*:function:Dev*" },
      { Effect: "Allow", Action: "sqs:Tag?ueue", Resource: "*", Condition: { StringEquals: { k: "v" } } },
      { Effect: "Deny", Action: "lambda:DeleteFunction", Resource: "*" },
      { Effect: "Deny", Action: "lambda:UpdateFunctionCode", Resource: "arn:aws:lambda:*:*:function:DevKeep" }
    ]
  };
  const gaps = (action: string, resource?: string): number =>
    check([policy], [{ action, why: "", ...(resource === undefined ? {} : { resource }) }]).gaps.length;
  assert.equal(gaps("Lambda:TagResource", "arn:aws:lambda:r:a:function:DevGame"), 0);
  assert.equal(gaps("lambda:TagResource", "arn:aws:lambda:r:a:event-source-mapping:x"), 1);
  assert.equal(gaps("lambda:TagResource"), 0);
  assert.equal(gaps("lambda:DeleteFunction"), 1);
  assert.equal(gaps("lambda:UpdateFunctionCode"), 0);
  assert.equal(gaps("lambda:UpdateFunctionCode", "arn:aws:lambda:r:a:function:DevKeep"), 1);
  assert.equal(gaps("s3:GetObject"), 1);
  assert.deepEqual(check([policy], [{ action: "sqs:TagQueue", why: "" }]).conditional, ["sqs:TagQueue (?)"]);
});
