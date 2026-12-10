import { Duration, Stack, type StackProps } from "aws-cdk-lib";
import * as iam from "aws-cdk-lib/aws-iam";
import type { Construct } from "constructs";
import { config, managedPolicyArn, type StageConfig } from "./config.ts";

export interface GithubDeployStackProps extends StackProps {
  readonly stage: StageConfig;
}

/**
 * The role GitHub Actions assumes to deploy one stage. Each trusts only jobs of its own GitHub
 * Environment (`dev`: only `main` may deploy to it; `production`: only `v*` tags), so a push to
 * `main` cannot assume prod's role. It can deploy CDK stacks only through the stage's own CDK
 * bootstrap roles (dev has its own qualifier); the site stack grants it the narrow S3 and
 * CloudFront permissions that publishing needs.
 */
export class GithubDeployStack extends Stack {
  readonly deployRole: iam.Role;

  constructor(scope: Construct, id: string, props: GithubDeployStackProps) {
    super(scope, id, props);

    const provider = iam.OpenIdConnectProvider.fromOpenIdConnectProviderArn(
      this,
      "GithubOidc",
      config.github.oidcProviderArn
    );
    const { repository } = config.github;
    const { environment, deployRoleName, name, cdkQualifier } = props.stage;

    this.deployRole = new iam.Role(this, "DeployRole", {
      roleName: deployRoleName,
      description: `GitHub Actions deploys ${name} from ${repository} in the ${environment} environment`,
      maxSessionDuration: Duration.hours(1),
      assumedBy: new iam.WebIdentityPrincipal(provider.openIdConnectProviderArn, {
        StringEquals: {
          "token.actions.githubusercontent.com:aud": "sts.amazonaws.com",
          "token.actions.githubusercontent.com:sub": `repo:${repository}:environment:${environment}`
        }
      })
    });

    const { account, region } = config.env;
    this.deployRole.addToPolicy(
      new iam.PolicyStatement({
        sid: "AssumeCdkBootstrapRoles",
        actions: ["sts:AssumeRole", "sts:TagSession"],
        resources: [`arn:aws:iam::${account}:role/cdk-${cdkQualifier}-*-role-${account}-${region}`]
      })
    );
    // The deploy job first checks that the hand-applied policies' live versions match the committed files
    // (scripts/check-managed-policies.ts), so a deploy never finds a missing grant halfway through.
    const { managedPolicies } = props.stage;
    if (managedPolicies.length > 0)
      this.deployRole.addToPolicy(
        new iam.PolicyStatement({
          sid: "ReadManagedPolicies",
          actions: ["iam:GetPolicy", "iam:GetPolicyVersion"],
          resources: managedPolicies.map((p) => managedPolicyArn(p.name))
        })
      );
  }
}
