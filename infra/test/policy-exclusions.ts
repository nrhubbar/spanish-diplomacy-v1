import type { Exclusion } from "./policy-coverage.ts";

/**
 * Handler actions the schemas list that these stacks do not need, each with its reason. "Deployed
 * without it" means the dev stack holding that type exists, so CloudFormation managed it without
 * the action. An entry that stops matching (the schema dropped the action, or a policy now allows
 * it) fails the stale-entry test below.
 */
export const exclusions: readonly Exclusion[] = [
  { type: "AWS::CertificateManager::Certificate", actions: ["acm-pca:*"], why: "private CAs only; ours is public" },
  { type: "AWS::Cognito::IdentityPool", actions: ["cognito-sync:*"], why: "no Cognito Sync streams or events" },
  { type: "AWS::Cognito::UserPool", actions: ["cognito-idp:AddCustomAttributes"], why: "no custom attributes" },
  { type: "AWS::Cognito::UserPool", actions: ["kms:*"], why: "no customer-managed key" },
  { type: "AWS::Cognito::UserPool", actions: ["iam:CreateServiceLinkedRole"], why: "dev's pool deployed without it" },
  { type: "AWS::Cognito::UserPoolClient", actions: ["cognito-idp:ListUserPoolClientSecrets"], why: "no client secret" },
  { type: "AWS::Cognito::UserPoolClient", actions: ["iam:CreateServiceLinkedRole"], why: "deployed without it" },
  { type: "AWS::Cognito::UserPoolDomain", actions: ["kms:*"], why: "no customer-managed key" },
  {
    type: "AWS::DynamoDB::Table",
    actions: ["dynamodb:*TableReplica", "iam:CreateServiceLinkedRole"],
    why: "one region, no global table replicas"
  },
  {
    type: "AWS::DynamoDB::Table",
    actions: ["kinesis:*", "dynamodb:*KinesisStreamingDestination"],
    why: "no Kinesis stream (the table's own stream is DynamoDB Streams)"
  },
  {
    type: "AWS::DynamoDB::Table",
    actions: [
      "dynamodb:ImportTable",
      "dynamodb:DescribeImport",
      "dynamodb:*Item",
      "dynamodb:Query",
      "dynamodb:Scan",
      "logs:*"
    ],
    why: "import from S3 (and the item and log calls it makes): not used"
  },
  {
    type: "AWS::DynamoDB::Table",
    actions: ["dynamodb:*ContributorInsights", "dynamodb:*ResourcePolicy"],
    why: "no contributor insights, no resource policy"
  },
  { type: "AWS::DynamoDB::Table", actions: ["kms:*"], why: "AWS-owned key" },
  { type: "AWS::IAM::Policy", actions: ["iam:*GroupPolicy", "iam:*UserPolicy"], why: "attached to roles only" },
  {
    type: "AWS::IAM::Role",
    actions: ["iam:PutRolePermissionsBoundary", "iam:DeleteRolePermissionsBoundary"],
    why: "denied on purpose: a role gets its boundary when it is created and it never changes"
  },
  { type: "AWS::Lambda::EventSourceMapping", actions: ["kms:*"], why: "no customer key on the filter criteria" },
  {
    type: "AWS::Lambda::Function",
    actions: ["ec2:*", "elasticfilesystem:*", "s3files:*"],
    why: "no VPC and no file system"
  },
  { type: "AWS::Lambda::Function", actions: ["ecr:*"], why: "zip code, not container images" },
  { type: "AWS::Lambda::Function", actions: ["kms:*"], why: "no customer key for the environment" },
  {
    type: "AWS::Logs::LogGroup",
    actions: [
      "logs:*KmsKey",
      "logs:*DataProtectionPolicy",
      "logs:*IndexPolicy",
      "logs:DescribeIndexPolicies",
      "logs:*ResourcePolicy",
      "logs:DescribeResourcePolicies",
      "logs:CreateLogDelivery",
      "logs:PutBearerTokenAuthentication",
      "logs:PutLogGroupDeletionProtection",
      "firehose:*"
    ],
    why: "retention only: no key, data protection, index, resource policy, delivery or deletion protection"
  },
  {
    type: "AWS::Pipes::Pipe",
    actions: ["logs:*", "firehose:*", "kms:*", "iam:CreateServiceLinkedRole"],
    why: "no log destination and an AWS-owned key: the job pipe's log delivery, key and role calls never run"
  },
  {
    type: "AWS::RUM::AppMonitor",
    actions: ["logs:*", "dynamodb:*"],
    why: "CloudWatch Logs copies off (its metric and resource-policy reads run on every create, so those are allowed)"
  },
  {
    type: "AWS::Route53::RecordSet",
    actions: ["route53:ListHostedZones"],
    why: "the zone id is given; deployed without it"
  },
  { type: "AWS::S3::Bucket", actions: ["s3tables:*"], why: "S3 Tables only" },
  { type: "AWS::StepFunctions::StateMachine", actions: ["kms:*"], why: "an AWS-owned key for the job state machine" }
];
