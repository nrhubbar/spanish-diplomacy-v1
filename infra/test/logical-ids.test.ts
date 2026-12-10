import assert from "node:assert/strict";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { test } from "node:test";
import { devDeployment } from "./support.ts";

/** Dev stacks that exist in the account. Their tables, pools and log groups are retained, so a new logical id orphans the old one and starts empty. */
const deployedStacks = ["SpanishDiplomacyDevAlerts", "SpanishDiplomacyDevGameApi", "SpanishDiplomacyDevSite"];

test("every resource of the deployed dev stacks keeps its logical id (a refactor must not replace the table or the pool)", () => {
  const actual: Record<string, Record<string, string>> = {};
  for (const stack of devDeployment().filter((s) => deployedStacks.includes(s.stackName))) {
    const resources = (stack.template as { Resources: Record<string, { Type: string }> }).Resources;
    actual[stack.stackName] = Object.fromEntries(
      Object.entries(resources)
        .filter(([, r]) => r.Type !== "AWS::CDK::Metadata")
        .map(([id, r]) => [id, r.Type])
        .sort(([a], [b]) => a!.localeCompare(b!))
    );
  }
  const file = new URL("./snapshots/dev-logical-ids.json", import.meta.url);
  if (!existsSync(file) || process.env["UPDATE_SNAPSHOTS"] === "1")
    writeFileSync(file, `${JSON.stringify(actual, null, 2)}\n`);
  const pinned = JSON.parse(readFileSync(file, "utf8")) as Record<string, Record<string, string>>;
  for (const name of deployedStacks) {
    const missing = Object.keys(pinned[name] ?? {}).filter((id) => actual[name]?.[id] !== pinned[name]?.[id]);
    assert.deepEqual(missing, [], `${name} lost or changed these resources`);
  }
  assert.deepEqual(actual, pinned, "new resources: rerun with UPDATE_SNAPSHOTS=1 once the diff is reviewed");
});
