import { Duration } from "aws-cdk-lib";
import * as cloudfront from "aws-cdk-lib/aws-cloudfront";
import * as origins from "aws-cdk-lib/aws-cloudfront-origins";
import * as iam from "aws-cdk-lib/aws-iam";
import * as lambda from "aws-cdk-lib/aws-lambda";
import { LogGroup, RetentionDays } from "aws-cdk-lib/aws-logs";
import { Construct } from "constructs";
import { config, gateParameterNames } from "./config.ts";

export interface DevGateProps {
  readonly domain: string;
  readonly googleClientId: string;
  readonly allowedEmails: readonly string[];
  /** PEM public key; its private half (in SSM) signs the cookies. */
  readonly publicKey: string;
}

/**
 * Puts the dev site behind Google sign-in using CloudFront's own signed cookies.
 *
 * - The site behaviour requires a valid CloudFront signed cookie (trusted key group), so an
 *   unsigned request never reaches S3. No code runs per site request.
 * - `/_auth/*` is public and goes to a small Lambda (Function URL, locked to this distribution
 *   by origin access control). It runs the Google sign-in, checks the verified email against the
 *   allow-list and sets the cookies for 12 hours.
 * - A missing or expired cookie makes CloudFront answer 403; a custom error response swaps in
 *   the Lambda's sign-in page (status 403).
 *
 * The allow-list is baked into the function's environment at deploy time, from a deploy
 * parameter. An empty list admits nobody.
 */
export class DevGate extends Construct {
  readonly keyGroup: cloudfront.KeyGroup;
  readonly keyPairId: string;
  readonly authOrigin: cloudfront.IOrigin;
  readonly errorResponses: cloudfront.ErrorResponse[];

  constructor(scope: Construct, id: string, props: DevGateProps) {
    super(scope, id);

    const publicKey = new cloudfront.PublicKey(this, "CookieKey", {
      comment: "Dev gate cookie signing key",
      encodedKey: props.publicKey
    });
    this.keyPairId = publicKey.publicKeyId;
    this.keyGroup = new cloudfront.KeyGroup(this, "CookieKeys", { items: [publicKey] });

    const fn = new lambda.Function(this, "Function", {
      description: "Dev site Google sign-in; issues CloudFront signed cookies",
      runtime: lambda.Runtime.NODEJS_22_X,
      architecture: lambda.Architecture.ARM_64,
      handler: "handler.handler",
      code: lambda.Code.fromAsset(new URL("../lambda/dev-gate", import.meta.url).pathname),
      memorySize: 256,
      timeout: Duration.seconds(10),
      logGroup: new LogGroup(this, "Logs", { retention: RetentionDays.ONE_MONTH }),
      environment: {
        SITE_DOMAIN: props.domain,
        GOOGLE_CLIENT_ID: props.googleClientId,
        ALLOWED_EMAILS: props.allowedEmails.join(","),
        KEY_PAIR_ID: publicKey.publicKeyId,
        GOOGLE_SECRET_PARAM: gateParameterNames.googleClientSecret,
        COOKIE_KEY_PARAM: gateParameterNames.cookiePrivateKey
      }
    });
    const { account, region } = config.env;
    fn.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ["ssm:GetParameter"],
        resources: Object.values(gateParameterNames).map((name) => `arn:aws:ssm:${region}:${account}:parameter${name}`)
      })
    );

    const url = fn.addFunctionUrl({ authType: lambda.FunctionUrlAuthType.AWS_IAM });
    this.authOrigin = origins.FunctionUrlOrigin.withOriginAccessControl(url);
    this.errorResponses = [
      {
        httpStatus: 403,
        responseHttpStatus: 403,
        responsePagePath: "/_auth/signin",
        ttl: Duration.seconds(0)
      }
    ];
  }
}
