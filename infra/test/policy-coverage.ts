/**
 * Offline check that the dev CloudFormation execution policies allow what CloudFormation will call
 * when it deploys the dev templates. Three rules, each from a gap a real deploy found:
 * - every resource's handler actions (the vendored resource-provider schemas) are allowed by name;
 * - a resource that carries tags (its own, or the stack's, which CloudFormation copies onto every
 *   taggable resource) needs its tagging actions on its own ARN;
 * - an `Fn::ImportValue` needs `cloudformation:DescribeStacks` on the exporting stack.
 * Conditions are noted, not evaluated: a conditional Allow counts as an allow.
 */
import { config } from "../lib/config.ts";

export interface Statement {
  readonly Sid?: string;
  readonly Effect: "Allow" | "Deny";
  readonly Action: string | readonly string[];
  readonly Resource: string | readonly string[];
  readonly Condition?: Record<string, unknown>;
}
export interface PolicyDocument {
  readonly Statement: readonly Statement[];
}

/** One call CloudFormation will make. `resource` is a sample ARN, or undefined when only the action is checked. */
export interface Need {
  readonly action: string;
  readonly resource?: string;
  /** Which stack, resource and rule asked for it. */
  readonly why: string;
}

export interface Result {
  readonly gaps: readonly Need[];
  /** Needs met only by statements with a condition, which this check does not evaluate. */
  readonly conditional: readonly string[];
}

export interface StackTemplate {
  readonly stackName: string;
  readonly tags: Record<string, string>;
  readonly template: unknown;
}

export interface ResourcePermissions {
  readonly types: Record<
    string,
    { readonly actions: readonly string[]; readonly taggable: boolean; readonly tagging: readonly string[] }
  >;
}

const { account, region } = config.env;

/** IAM wildcards: `*` is any run of characters, `?` one. Actions ignore case; ARNs do not. */
function glob(pattern: string, value: string, ignoreCase: boolean): boolean {
  const body = pattern
    .replaceAll(/[.+^${}()|[\]\\]/gu, "\\$&")
    .replaceAll("*", ".*")
    .replaceAll("?", ".");
  return new RegExp(`^${body}$`, ignoreCase ? "iu" : "u").test(value);
}

const list = (value: string | readonly string[]): readonly string[] => (typeof value === "string" ? [value] : value);

export const actionMatches = (pattern: string, action: string): boolean => glob(pattern, action, true);

function matches(statement: Statement, need: Need): boolean {
  if (!list(statement.Action).some((a) => actionMatches(a, need.action))) return false;
  const { resource } = need;
  // An action-only need is met by an Allow on any resource, and blocked only by a Deny on every resource.
  if (resource === undefined) return statement.Effect === "Allow" || list(statement.Resource).includes("*");
  return list(statement.Resource).some((r) => glob(r, resource, false));
}

/** Checks the needs against the policies: an unconditional Deny that matches wins; otherwise some Allow must match. */
export function check(policies: readonly PolicyDocument[], needs: readonly Need[]): Result {
  const statements = policies.flatMap((p) => p.Statement);
  const gaps: Need[] = [];
  const conditional = new Set<string>();
  for (const need of needs) {
    const denied = statements.some((s) => s.Effect === "Deny" && s.Condition === undefined && matches(s, need));
    const allows = statements.filter((s) => s.Effect === "Allow" && matches(s, need));
    if (denied || allows.length === 0) gaps.push(need);
    else if (allows.every((s) => s.Condition !== undefined))
      conditional.add(`${need.action} (${allows.map((s) => s.Sid ?? "?").join(", ")})`);
  }
  return { conditional: [...conditional].sort(), gaps };
}

interface Resource {
  readonly Type: string;
  readonly Properties?: Record<string, unknown>;
}

/** CloudFormation's generated physical name: stack name, logical id, a random suffix. */
const generated = (stackName: string, logicalId: string): string => `${stackName}-${logicalId}-SAMPLE0SUFFIX`;

/** The name a resource will have: its explicit name property when that is a plain string, else the generated one. */
function nameOf(stackName: string, logicalId: string, resource: Resource, property: string): string {
  const explicit = resource.Properties?.[property];
  return typeof explicit === "string" ? explicit : generated(stackName, logicalId);
}

/**
 * A sample ARN for the resource, where its shape is known before it exists (ids AWS picks are
 * filled with sample values). Undefined for types whose tagging is checked by action only.
 */
export function sampleArn(stackName: string, logicalId: string, resource: Resource): string | undefined {
  const name = (property: string): string => nameOf(stackName, logicalId, resource, property);
  const arn = (service: string, rest: string, where: string = region): string =>
    `arn:aws:${service}:${where}:${account}:${rest}`;
  switch (resource.Type) {
    case "AWS::ApiGatewayV2::Api":
      return `arn:aws:apigateway:${region}::/apis/sampleapi`;
    case "AWS::ApiGatewayV2::Stage":
      return `arn:aws:apigateway:${region}::/apis/sampleapi/stages/${name("StageName")}`;
    case "AWS::CloudWatch::Alarm":
      return arn("cloudwatch", `alarm:${name("AlarmName")}`);
    case "AWS::CloudWatch::Dashboard":
      return arn("cloudwatch", `dashboard/${name("DashboardName")}`, "");
    case "AWS::Cognito::IdentityPool":
      return arn("cognito-identity", `identitypool/${region}:00000000-0000-0000-0000-000000000000`);
    case "AWS::Cognito::UserPool":
      return arn("cognito-idp", `userpool/${region}_SAMPLE`);
    case "AWS::DynamoDB::Table":
      return arn("dynamodb", `table/${name("TableName")}`);
    case "AWS::Events::Rule":
      return arn("events", `rule/${name("Name")}`);
    case "AWS::IAM::Role":
      return `arn:aws:iam::${account}:role/${name("RoleName")}`;
    case "AWS::Lambda::EventSourceMapping":
      return arn("lambda", "event-source-mapping:00000000-0000-0000-0000-000000000000");
    case "AWS::Lambda::Function":
      return arn("lambda", `function:${name("FunctionName")}`);
    case "AWS::Logs::LogGroup":
      return arn("logs", `log-group:${name("LogGroupName")}`);
    case "AWS::Pipes::Pipe":
      return arn("pipes", `pipe/${name("Name")}`);
    case "AWS::RUM::AppMonitor":
      return arn("rum", `appmonitor/${name("Name")}`);
    case "AWS::S3::Bucket":
      return `arn:aws:s3:::${name("BucketName").toLowerCase()}`;
    case "AWS::SNS::Topic":
      return arn("sns", name("TopicName"));
    case "AWS::SQS::Queue":
      return arn("sqs", name("QueueName"));
    case "AWS::StepFunctions::StateMachine":
      return arn("states", `stateMachine:${name("StateMachineName")}`);
    default:
      return undefined;
  }
}

/** Every `Fn::ImportValue` name in a template (CDK writes them as `<exporting stack>:<export>`). */
export function importsOf(template: unknown): string[] {
  const found: string[] = [];
  const walk = (node: unknown): void => {
    if (Array.isArray(node)) node.forEach(walk);
    else if (node !== null && typeof node === "object")
      for (const [key, value] of Object.entries(node)) {
        if (key === "Fn::ImportValue") found.push(typeof value === "string" ? value : JSON.stringify(value));
        else walk(value);
      }
  };
  walk(template);
  return found;
}

/** Whether the template gives the resource tags of its own (`Tags`, or Cognito's `UserPoolTags`). */
const hasOwnTags = (resource: Resource): boolean =>
  ["Tags", "UserPoolTags", "IdentityPoolTags"].some((p) => resource.Properties?.[p] !== undefined);

/** Tagging actions that change tags. Reading tags back is not required: dev deployed tagged roles without `iam:ListRoleTags`. */
export const changesTags = (action: string): boolean => !/:(List|Get|Describe)/u.test(action);

/** Handler actions a resource type does not call for the way these stacks use it (`actions` may hold IAM wildcards). */
export interface Exclusion {
  readonly type: string;
  readonly actions: readonly string[];
  readonly why: string;
}

/**
 * A handler action as a need. Most are checked by name; a service-linked role is checked on its ARN,
 * `role/aws-service-role/<service>.amazonaws.com/...`, so a grant for one service's role covers no other.
 */
export function handlerNeed(type: string, action: string, why: string): Need {
  if (action.toLowerCase() !== "iam:createservicelinkedrole") return { action, why };
  const service = (type.split("::")[1] ?? "").toLowerCase();
  return { action, resource: `arn:aws:iam::${account}:role/aws-service-role/${service}.amazonaws.com/SAMPLE`, why };
}

/** What the stacks ask of the execution role, less the excluded handler actions (tagging and imports are never excluded). */
export function needsOf(
  stacks: readonly StackTemplate[],
  permissions: ResourcePermissions,
  exclusions: readonly Exclusion[]
): Need[] {
  const needs: Need[] = [];
  for (const stack of stacks) {
    const resources = (stack.template as { Resources: Record<string, Resource> }).Resources;
    for (const [logicalId, resource] of Object.entries(resources)) {
      if (resource.Type === "AWS::CDK::Metadata") continue;
      const where = `${stack.stackName}/${logicalId} (${resource.Type})`;
      const vendored = permissions.types[resource.Type];
      if (vendored === undefined) throw new Error(`${resource.Type} is not in resource-permissions.json: refresh it`);
      const skip = exclusions.filter((e) => e.type === resource.Type).flatMap((e) => e.actions);
      for (const action of vendored.actions)
        if (!skip.some((pattern) => actionMatches(pattern, action)))
          needs.push(handlerNeed(resource.Type, action, `${where} handler`));
      const tagged = hasOwnTags(resource) || (vendored.taggable && Object.keys(stack.tags).length > 0);
      if (tagged) {
        const resourceArn = sampleArn(stack.stackName, logicalId, resource);
        for (const action of vendored.tagging.filter(changesTags))
          needs.push({ action, why: `${where} tags`, ...(resourceArn === undefined ? {} : { resource: resourceArn }) });
      }
    }
    for (const name of importsOf(stack.template)) {
      const exporter = name.split(":")[0] ?? name;
      needs.push({
        action: "cloudformation:DescribeStacks",
        resource: `arn:aws:cloudformation:${region}:${account}:stack/${exporter}/00000000-0000-0000-0000-000000000000`,
        why: `${stack.stackName} imports ${name}`
      });
    }
  }
  return needs;
}
