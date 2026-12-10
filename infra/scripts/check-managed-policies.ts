/**
 * Before a deploy: the live default version of each hand-applied managed policy (the dev boundary
 * and execution policies) must be the committed file. A grant committed but not yet applied would
 * otherwise surface as AccessDenied halfway through a CloudFormation update. Needs the deploy role's
 * iam:GetPolicy and iam:GetPolicyVersion on those policies (lib/github-deploy-stack.ts).
 *
 *   STAGE=dev npx tsx scripts/check-managed-policies.ts
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { isDeepStrictEqual } from "node:util";
import { managedPolicyArn, stages, type ManagedPolicyFile } from "../lib/config.ts";

/** Runs the AWS CLI with these arguments and returns its JSON output. */
export type Aws = (args: readonly string[]) => unknown;

const bootstrap = new URL("../bootstrap/", import.meta.url);

/** IAM returns the document URL-encoded; the CLI usually decodes it, but not always. */
const asDocument = (value: unknown): unknown =>
  typeof value === "string" ? JSON.parse(decodeURIComponent(value)) : value;

/** The command that makes the committed file the live version (run with admin credentials). */
export const applyCommand = (policy: ManagedPolicyFile): string =>
  `aws iam create-policy-version --set-as-default --policy-arn ${managedPolicyArn(policy.name)} --policy-document file://infra/bootstrap/${policy.file}`;

/** One line per policy whose live default version differs from its file; empty when all match. */
export function policyDrift(policies: readonly ManagedPolicyFile[], aws: Aws): string[] {
  const problems: string[] = [];
  for (const policy of policies) {
    const arn = managedPolicyArn(policy.name);
    const live = aws(["iam", "get-policy", "--policy-arn", arn]) as { Policy: { DefaultVersionId: string } };
    const version = live.Policy.DefaultVersionId;
    const document = aws(["iam", "get-policy-version", "--policy-arn", arn, "--version-id", version]) as {
      PolicyVersion: { Document: unknown };
    };
    const committed: unknown = JSON.parse(readFileSync(new URL(policy.file, bootstrap), "utf8"));
    if (!isDeepStrictEqual(asDocument(document.PolicyVersion.Document), committed))
      problems.push(
        `${policy.name} (live ${version}) is not bootstrap/${policy.file}. Apply it: ${applyCommand(policy)}`
      );
  }
  return problems;
}

const cli: Aws = (args) =>
  JSON.parse(
    execFileSync("aws", [...args, "--output", "json"], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] })
  );

function main(): void {
  const name = process.env["STAGE"];
  if (name !== "dev" && name !== "prod") throw new Error("set STAGE=dev or prod");
  let problems: string[];
  try {
    problems = policyDrift(stages[name].managedPolicies, cli);
  } catch (error) {
    const message = String((error as { stderr?: unknown }).stderr ?? error);
    console.error(
      `::error::Could not read the ${name} managed policies: ${message.trim()}\n` +
        "If this is AccessDenied, the deploy role or the dev boundary lacks iam:GetPolicy and iam:GetPolicyVersion: " +
        "the owner applies the boundary and deploys the deploy-role stack once (infra/README.md, the live policy check)."
    );
    process.exit(1);
  }
  for (const problem of problems) console.error(`::error::${problem}`);
  if (problems.length > 0) process.exit(1);
  console.log(`${String(stages[name].managedPolicies.length)} ${name} managed policies match their files.`);
}

// Run as a script (not when a test imports it). Compared as file URLs, so no path spelling can skip the check.
if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) main();
