/** Everything account-specific lives here. Stages differ only by what is in `stages`. */
export const config = {
  env: { account: "756988898359", region: "us-east-1" },
  /** Existing public hosted zone, shared with the personal website. Referenced, never managed. */
  hostedZone: { zoneName: "nicholas-hubbard.com", hostedZoneId: "Z00688743ABCVAHBVDBW7" },
  github: {
    /** Existing account-wide provider, shared with other repositories. Imported, never managed. */
    oidcProviderArn: "arn:aws:iam::756988898359:oidc-provider/token.actions.githubusercontent.com",
    repository: "nrhubbar/spanish-diplomacy-v1"
  }
} as const;

export type StageName = "dev" | "prod";
/** How much the server Lambdas log (their `LOG_LEVEL`): dev says more, prod keeps to the essentials. */
export type LogLevel = "debug" | "info";
export const stageNames: readonly StageName[] = ["dev", "prod"];

export interface StageConfig {
  readonly name: StageName;
  /** Record name inside the hosted zone; the site is `<subdomain>.<zoneName>`. */
  readonly subdomain: string;
  /** Prefix of every stack id. Prod's is the original, so its stacks keep their names. */
  readonly stackPrefix: string;
  readonly deployRoleName: string;
  /**
   * The GitHub Environment whose jobs may assume the deploy role (the OIDC `sub` is
   * `repo:<repository>:environment:<name>`). The environment's own deployment rule restricts which
   * refs may use it: dev only `main`, production only `v*` tags. A workflow edited on a branch
   * cannot get around that rule, which is why the trust names the environment, not a ref.
   */
  readonly environment: string;
  /** CDK bootstrap qualifier: the deploy role may assume only this bootstrap's roles. Prod keeps the default. */
  readonly cdkQualifier: string;
  /** Managed policy (created once by the owner, see bootstrap/) that caps every IAM role the stage's stacks create. Dev only. */
  readonly permissionsBoundaryName: string | undefined;
  /** True when the stage's stacks use the stage's own qualifier (prod keeps the default synthesizer, so its template is unchanged). */
  readonly ownBootstrap: boolean;
  /** The whole site sits behind Google sign-in (see lib/dev-gate.ts). */
  readonly gated: boolean;
  /** Cognito Hosted UI domain prefix: `<prefix>.auth.<region>.amazoncognito.com`. Unique across AWS in the region. */
  readonly authDomainPrefix: string;
  /** Origins besides the site's own that the API and the sign-in accept: a developer's own machine, dev only. Cognito takes plain HTTP only for localhost. */
  readonly extraOrigins: readonly string[];
  /** Origins that only the API's CORS list admits (not sign-in return pages). */
  readonly extraCorsOrigins: readonly string[];
  /**
   * Managed policies the owner applies by hand from `bootstrap/` (the boundary and the CloudFormation
   * execution policies). The deploy job compares their live default versions with the files first.
   */
  readonly managedPolicies: readonly ManagedPolicyFile[];
  /** Every server Lambda's `LOG_LEVEL`. */
  readonly logLevel: LogLevel;
}

export interface ManagedPolicyFile {
  readonly name: string;
  /** The committed document, under `infra/bootstrap/`. */
  readonly file: string;
}

export const managedPolicyArn = (name: string): string => `arn:aws:iam::${config.env.account}:policy/${name}`;

export const stages: Readonly<Record<StageName, StageConfig>> = {
  prod: {
    name: "prod",
    subdomain: "spanish-diplomacy",
    stackPrefix: "SpanishDiplomacy",
    deployRoleName: "spanish-diplomacy-github-deploy",
    environment: "production",
    cdkQualifier: "hnb659fds",
    ownBootstrap: false,
    permissionsBoundaryName: undefined,
    gated: false,
    authDomainPrefix: "spanish-diplomacy-prod",
    extraOrigins: [],
    extraCorsOrigins: [],
    // Prod uses the stock bootstrap: nothing hand-applied to compare.
    managedPolicies: [],
    logLevel: "info"
  },
  dev: {
    name: "dev",
    subdomain: "dev.spanish-diplomacy",
    stackPrefix: "SpanishDiplomacyDev",
    deployRoleName: "spanish-diplomacy-dev-github-deploy",
    environment: "dev",
    cdkQualifier: "sddev",
    ownBootstrap: true,
    permissionsBoundaryName: "spanish-diplomacy-dev-boundary",
    gated: true,
    authDomainPrefix: "spanish-diplomacy-dev",
    // `npm run dev:remote`: the local page against dev.
    extraOrigins: ["http://localhost:5173"],
    extraCorsOrigins: ["http://127.0.0.1:5173"],
    managedPolicies: [
      { name: "spanish-diplomacy-dev-boundary", file: "dev-boundary-policy.json" },
      { name: "spanish-diplomacy-dev-cfn-exec", file: "dev-cfn-exec-policy.json" },
      { name: "spanish-diplomacy-dev-cfn-exec-data", file: "dev-cfn-exec-data-policy.json" }
    ],
    logLevel: "debug"
  }
};

export const siteDomain = (stage: StageConfig): string => `${stage.subdomain}.${config.hostedZone.zoneName}`;
export const siteStackId = (stage: StageConfig): string => `${stage.stackPrefix}Site`;
export const githubStackId = (stage: StageConfig): string => `${stage.stackPrefix}GithubDeploy`;
export const gameApiStackId = (stage: StageConfig): string => `${stage.stackPrefix}GameApi`;
export const alertsStackId = (stage: StageConfig): string => `${stage.stackPrefix}Alerts`;
export const monitoringStackId = (stage: StageConfig): string => `${stage.stackPrefix}Monitoring`;
/** The account-wide cost budget lives in prod's app only (one budget for both stages). */
export const budgetStackId = "SpanishDiplomacyBudgets";

/** SSM SecureString parameters the owner creates once per stage; the gate Lambda reads them at run time. */
export const gateParameterNames = {
  googleClientSecret: "/spanish-diplomacy/dev/gate/google-client-secret",
  cookiePrivateKey: "/spanish-diplomacy/dev/gate/cookie-private-key"
} as const;

/**
 * Deploy-time parameters. They come from the environment (GitHub secrets in CI, the owner's shell
 * locally) and are never committed. Missing values synthesize as locked-down placeholders (an empty allow-list; a key CloudFront rejects) so
 * `cdk synth` needs no secrets; the workflow refuses to deploy while one is empty.
 */
/** SecretsManager secret the owner creates per stage: the Google OAuth client secret Cognito signs in with. */
export const googleSecretName = (stage: StageConfig): string =>
  `spanish-diplomacy/${stage.name}/cognito-google-client-secret`;

/**
 * SecretsManager secret the owner creates per stage: the web push signing key (VAPID private key,
 * 32 bytes, base64url). The turn Lambda reads it at cold start; the public half is derived from it.
 */
export const vapidSecretName = (stage: StageConfig): string => `spanish-diplomacy/${stage.name}/vapid-private-key`;

export interface DeployParams {
  /** Comma-separated in DEV_GATE_ALLOWED_EMAILS. Empty means nobody can sign in. */
  readonly devAllowedEmails: readonly string[];
  /** Public OAuth client id of the Google client the dev gate uses (DEV_GATE_GOOGLE_CLIENT_ID). */
  readonly devGoogleClientId: string;
  /** PEM public key whose private half signs the dev cookies (DEV_GATE_PUBLIC_KEY). Not secret. */
  readonly devGatePublicKey: string;
  /** Emails that may sign in to the game API of the stage being deployed (API_ALLOWED_EMAILS; each GitHub Environment holds its own list). Empty admits nobody. */
  readonly apiAllowedEmails: readonly string[];
  /** Public OAuth client id of the Google client Cognito uses (API_GOOGLE_CLIENT_ID). */
  readonly apiGoogleClientId: string;
  /** Where alarms go (ALARM_EMAIL). Without it no alerts stack is created. */
  readonly alarmEmail: string | undefined;
}

export function paramsFromEnv(env: NodeJS.ProcessEnv = process.env): DeployParams {
  const alarm = env["ALARM_EMAIL"]?.trim();
  return {
    devAllowedEmails: (env["DEV_GATE_ALLOWED_EMAILS"] ?? "")
      .split(",")
      .map((e) => e.trim().toLowerCase())
      .filter((e) => e !== ""),
    devGoogleClientId: env["DEV_GATE_GOOGLE_CLIENT_ID"]?.trim() || "unset.apps.googleusercontent.com",
    devGatePublicKey:
      env["DEV_GATE_PUBLIC_KEY"]?.replaceAll("\\n", "\n").trim() ||
      "-----BEGIN PUBLIC KEY-----\nUNSET\n-----END PUBLIC KEY-----",
    apiAllowedEmails: (env["API_ALLOWED_EMAILS"] ?? "")
      .split(",")
      .map((e) => e.trim().toLowerCase())
      .filter((e) => e !== ""),
    apiGoogleClientId: env["API_GOOGLE_CLIENT_ID"]?.trim() || "unset.apps.googleusercontent.com",
    alarmEmail: alarm === undefined || alarm === "" ? undefined : alarm
  };
}
