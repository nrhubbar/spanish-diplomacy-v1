import type { CloudFormationStackArtifact } from "aws-cdk-lib/cx-api";
import { buildApp } from "../lib/app.ts";
import type { DeployParams } from "../lib/config.ts";

/** Deploy parameters for tests: placeholders only, and an alarm email so the monitoring is built as CI deploys it. */
export const testParams: DeployParams = {
  devAllowedEmails: ["gate@example.com"],
  devGoogleClientId: "gate.apps.googleusercontent.com",
  devGatePublicKey: "-----BEGIN PUBLIC KEY-----\nabc\n-----END PUBLIC KEY-----",
  apiAllowedEmails: ["friend@example.com"],
  apiGoogleClientId: "api-client.apps.googleusercontent.com",
  alarmEmail: "owner@example.com"
};

let devStacks: readonly CloudFormationStackArtifact[] | undefined;

/**
 * The dev stacks exactly as the pipeline deploys them, through the dev CloudFormation execution
 * role: alarm stacks included, the deploy-role stack left out (the owner deploys that one by hand).
 */
export function devDeployment(): readonly CloudFormationStackArtifact[] {
  devStacks ??= buildApp("dev", testParams, undefined, { includeDeployRoleStack: false }).synth().stacks;
  return devStacks;
}
