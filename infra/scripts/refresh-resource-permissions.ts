/**
 * Refreshes `test/resource-permissions.json`: for every resource type in the dev stacks, the IAM
 * actions CloudFormation's handlers may call (create, read, update and delete) and the actions it
 * tags with. They come from the public CloudFormation resource-provider schemas, so the policy
 * coverage test runs offline. Run it when a dev stack gains a resource type (the test says so):
 *
 *   (cd infra && npx tsx scripts/refresh-resource-permissions.ts)
 *
 * It downloads one public zip (no AWS credentials, no account call) into a fresh temporary
 * directory, reads only the JSON files it needs, and rewrites the vendored file.
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildApp } from "../lib/app.ts";
import { config, paramsFromEnv } from "../lib/config.ts";

const schemaZip = `https://schema.cloudformation.${config.env.region}.amazonaws.com/CloudformationSchema.zip`;
const out = new URL("../test/resource-permissions.json", import.meta.url);

interface ProviderSchema {
  readonly handlers?: Record<string, { readonly permissions?: readonly string[] }>;
  readonly tagging?: { readonly taggable?: boolean; readonly permissions?: readonly string[] };
}

/** The types the pipeline deploys to dev: alarms included, the hand-deployed role stack left out. */
function devResourceTypes(): string[] {
  const params = { ...paramsFromEnv({}), alarmEmail: "owner@example.com" };
  const stacks = buildApp("dev", params, undefined, { includeDeployRoleStack: false }).synth().stacks;
  const types = stacks.flatMap((s) =>
    Object.values((s.template as { Resources: Record<string, { Type: string }> }).Resources).map((r) => r.Type)
  );
  return [...new Set(types)].filter((t) => t.startsWith("AWS::") && t !== "AWS::CDK::Metadata").sort();
}

/** `AWS::Lambda::EventSourceMapping` is `aws-lambda-eventsourcemapping.json` in the zip. */
const fileOf = (type: string): string => `${type.toLowerCase().replaceAll("::", "-")}.json`;

function main(): void {
  const dir = mkdtempSync(join(tmpdir(), "cfn-schema-"));
  try {
    const zip = join(dir, "schema.zip");
    execFileSync("curl", ["--fail", "--silent", "--show-error", "--max-time", "120", "-o", zip, schemaZip], {
      stdio: ["ignore", "inherit", "inherit"]
    });
    const types: Record<string, { actions: string[]; taggable: boolean; tagging: string[] }> = {};
    for (const type of devResourceTypes()) {
      const schema = JSON.parse(
        execFileSync("unzip", ["-p", zip, fileOf(type)], { encoding: "utf8" })
      ) as ProviderSchema;
      const handlers = schema.handlers ?? {};
      const actions = ["create", "read", "update", "delete"].flatMap((h) => handlers[h]?.permissions ?? []);
      types[type] = {
        actions: [...new Set(actions)].sort(),
        taggable: schema.tagging?.taggable ?? false,
        tagging: [...(schema.tagging?.permissions ?? [])].sort()
      };
    }
    const file = { source: schemaZip, handlers: ["create", "read", "update", "delete"], types };
    writeFileSync(out, `${JSON.stringify(file, null, 2)}\n`);
    console.log(`Wrote ${String(Object.keys(types).length)} types to ${out.pathname}`);
  } finally {
    rmSync(dir, { force: true, recursive: true });
  }
}

main();
