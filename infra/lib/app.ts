import { App, CliCredentialsStackSynthesizer, DefaultStackSynthesizer, type Stack, Tags } from "aws-cdk-lib";
import * as iam from "aws-cdk-lib/aws-iam";
import { AlertsStack } from "./alerts-stack.ts";
import {
  alertsStackId,
  budgetStackId,
  config,
  gameApiStackId,
  githubStackId,
  monitoringStackId,
  siteStackId,
  stageNames,
  stages,
  type DeployParams,
  type StageName
} from "./config.ts";
import { GameApiStack } from "./game-api-stack.ts";
import { GithubDeployStack } from "./github-deploy-stack.ts";
import { BudgetStack, MonitoringStack } from "./monitoring-stack.ts";
import { StaticSiteStack } from "./static-site-stack.ts";

export interface BuildOptions {
  /**
   * False leaves the stage's GithubDeploy stack out. The pipeline sets it for dev: the dev deploy
   * role is not allowed to change its own role stack, which the owner deploys with admin credentials.
   */
  readonly includeDeployRoleStack?: boolean;
}

/** Builds the stacks of the chosen stages ("all" builds both). One stage's deploy never touches the other's stacks. */
export function buildApp(
  selection: StageName | "all",
  params: DeployParams,
  app: App = new App(),
  options: BuildOptions = {}
): App {
  Tags.of(app).add("project", "spanish-diplomacy");

  for (const name of stageNames) {
    if (selection !== "all" && selection !== name) continue;
    const stage = stages[name];

    // Dev has its own bootstrap (qualifier), so its deploys never use prod's CDK roles or asset bucket.
    // Prod keeps the default synthesizer so its templates stay exactly as they were.
    const synthesizer = (): DefaultStackSynthesizer | undefined =>
      stage.ownBootstrap ? new DefaultStackSynthesizer({ qualifier: stage.cdkQualifier }) : undefined;

    // The dev deploy-role stack is deployed with the owner's own credentials (no bootstrap roles), because the
    // dev CloudFormation execution role is forbidden to alter the deploy role (bootstrap/dev-cfn-exec-policy.json).
    const github =
      options.includeDeployRoleStack === false
        ? undefined
        : new GithubDeployStack(app, githubStackId(stage), {
            env: config.env,
            stage,
            synthesizer: stage.ownBootstrap ? new CliCredentialsStackSynthesizer() : undefined,
            description: `GitHub Actions OIDC deploy role for Spanish Diplomacy (${name})`
          });

    // The API first: the site's /config.json carries its addresses (so the site stack reads the API's exports).
    const api = new GameApiStack(app, gameApiStackId(stage), {
      env: config.env,
      stage,
      synthesizer: synthesizer(),
      description: `Spanish Diplomacy game API - Cognito, API Gateway, Lambda, DynamoDB (${name})`,
      allowedEmails: params.apiAllowedEmails,
      googleClientId: params.apiGoogleClientId
    });

    const site = new StaticSiteStack(app, siteStackId(stage), {
      env: config.env,
      stage,
      synthesizer: synthesizer(),
      description: "Spanish Diplomacy static site - S3, CloudFront, ACM, Route 53",
      terminationProtection: true,
      publisherRoleName: stage.deployRoleName,
      siteConfig: api.siteConfig(stage),
      gate: stage.gated
        ? {
            googleClientId: params.devGoogleClientId,
            allowedEmails: params.devAllowedEmails,
            publicKey: params.devGatePublicKey
          }
        : undefined
    });
    // The site stack attaches its publish policy to the deploy role by name, so the role must exist first.
    if (github !== undefined) site.addStackDependency(github);

    const stacks: Stack[] = github === undefined ? [site, api] : [github, site, api];
    if (params.alarmEmail !== undefined) {
      const alerts = new AlertsStack(app, alertsStackId(stage), {
        env: config.env,
        synthesizer: synthesizer(),
        alarmEmail: params.alarmEmail,
        description: `Spanish Diplomacy alarm topic (${name})`
      });
      stacks.push(
        alerts,
        new MonitoringStack(app, monitoringStackId(stage), {
          env: config.env,
          synthesizer: synthesizer(),
          stage,
          topic: alerts.topic,
          api,
          description: `Spanish Diplomacy alarms, dashboard and RUM (${name})`
        })
      );
      // The account's one cost budget, made by prod's app so two stages never create it twice.
      if (name === "prod")
        stacks.push(
          new BudgetStack(app, budgetStackId, {
            env: config.env,
            alarmEmail: params.alarmEmail,
            description: "Spanish Diplomacy monthly cost alarms ($25, $40, $50; alarms only)"
          })
        );
    }
    // Separate stage tag only where it cannot alter an existing stack: prod's resources stay as they were.
    if (name === "dev") for (const stack of stacks) Tags.of(stack).add("stage", name);
    // Every role a dev stack creates is capped by the boundary the dev CloudFormation role requires.
    if (stage.permissionsBoundaryName !== undefined) {
      for (const stack of stacks) {
        iam.PermissionsBoundary.of(stack).apply(
          iam.ManagedPolicy.fromManagedPolicyArn(
            stack,
            "DevBoundary",
            `arn:aws:iam::${config.env.account}:policy/${stage.permissionsBoundaryName}`
          )
        );
      }
    }
  }
  return app;
}

export const optionsFromEnv = (env: NodeJS.ProcessEnv = process.env): BuildOptions => ({
  includeDeployRoleStack: env["OMIT_DEPLOY_ROLE_STACK"] !== "true"
});

export function selectionFromEnv(value: string | undefined): StageName | "all" {
  const stage = value?.trim() || "all";
  if (stage !== "all" && stage !== "dev" && stage !== "prod")
    throw new Error(`STAGE must be dev, prod or all, not "${stage}"`);
  return stage;
}
