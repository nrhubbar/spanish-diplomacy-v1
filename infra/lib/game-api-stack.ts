import { AssetHashType, CfnOutput, Duration, RemovalPolicy, SecretValue, Stack, Tags, type StackProps } from "aws-cdk-lib";
import * as apigwv2 from "aws-cdk-lib/aws-apigatewayv2";
import { HttpUserPoolAuthorizer } from "aws-cdk-lib/aws-apigatewayv2-authorizers";
import { HttpLambdaIntegration } from "aws-cdk-lib/aws-apigatewayv2-integrations";
import * as cognito from "aws-cdk-lib/aws-cognito";
import * as dynamodb from "aws-cdk-lib/aws-dynamodb";
import * as iam from "aws-cdk-lib/aws-iam";
import * as lambda from "aws-cdk-lib/aws-lambda";
import { DynamoEventSource, SqsDlq } from "aws-cdk-lib/aws-lambda-event-sources";
import { LogGroup, RetentionDays } from "aws-cdk-lib/aws-logs";
import * as sqs from "aws-cdk-lib/aws-sqs";
import { buildSync } from "esbuild";
import type { Construct } from "constructs";
import { googleSecretName, siteDomain, vapidSecretName, type StageConfig } from "./config.ts";
import { SocketApi } from "./socket-stack.ts";
import { grantVapid, TurnService } from "./turn-stack.ts";
import { gameExpiry, gameTable } from "../../src/server/store/table.ts";

export interface GameApiStackProps extends StackProps {
  /** Emails allowed to sign in (a deploy parameter, never in the repository). Empty admits nobody. */
  readonly allowedEmails: readonly string[];
  /** Public id of the Google OAuth client Cognito uses. */
  readonly googleClientId: string;
  readonly stage: StageConfig;
}

/** The public actions: one route each, `POST /<Action>`. `test/game-api-stack.test.ts` checks this list against the handlers'. */
export const gameActions = [
  "CreateGame", "GetGame", "ListGames", "StartGame", "StopGame", "DeleteGame", "AssociateSeat", "DisassociateSeat",
  "StartSeat", "StopSeat", "CreateOrders", "GetTurn", "ListTurns", "RequestSeat", "ApproveSeat",
  "CreatePushSubscription", "DeletePushSubscription",
  "CreateDraft", "AmendDraft", "MarkDraft", "AbandonDraft", "EndAgreement",
  "ChatSay", "ChatAsk", "ChatOpenGroup", "ChatMute", "ChatReport", "ChatClearReport", "AdviseTreaty"
] as const;

/** Throttling for about 20 players: 10 calls a second sustained, bursts of 20. Refused calls are free. */
export const throttle = { burstLimit: 20, rateLimit: 10 } as const;

/**
 * The five treaty actions, the six talk actions and the advice action write the game (all but the advice)  and are chatty while people negotiate, so each route has a limit of its own: 5 calls a second,
 * bursts of 10. HTTP API route limits apply per route and across ALL players, not per player, and each route already also had the
 * stage's 10 a second. So these routes do not take End Turn's budget: they add up to 25 a second of Lambda load on top of it, and
 * one adversarial player can use up MarkDraft's 5 a second for every game (the cap of 60 accepted commands a turn per seat bounds
 * writes, not these calls). A per-player limit (a counter keyed by the token's subject, kept in the authorizer or the table) is worth
 * building if that is ever seen: the numbers here are for about 20 players and a handful of games.
 */
export const treatyActions = ["CreateDraft", "AmendDraft", "MarkDraft", "AbandonDraft", "EndAgreement", "ChatSay", "ChatAsk", "ChatOpenGroup", "ChatMute", "ChatReport", "ChatClearReport", "AdviseTreaty"] as const;
export const treatyThrottle = { burstLimit: 10, rateLimit: 5 } as const;

const sourceDir = new URL("../../src/server/lambda", import.meta.url).pathname;
const allowListDir = new URL("../lambda/allow-list", import.meta.url).pathname;

/**
 * A Lambda's code: a file under `src/server/lambda` bundled with esbuild (infra's own dependency) in
 * this process, the AWS SDK left to the runtime. No Docker, and nothing in the game's own
 * dependencies; the same approach as the turn service. The asset hash is the bundle's.
 */
function bundled(file: string): lambda.Code {
  const entry = `${sourceDir}/${file}`;
  return lambda.Code.fromAsset(sourceDir, {
    assetHashType: AssetHashType.OUTPUT,
    bundling: {
      image: lambda.Runtime.NODEJS_22_X.bundlingImage,
      local: {
        tryBundle: (outputDir) => {
          buildSync({ bundle: true, entryPoints: [entry], external: ["@aws-sdk/*"], format: "cjs", logLevel: "silent", minify: true, outfile: `${outputDir}/index.js`, platform: "node", target: "node22" });
          return true;
        }
      }
    }
  });
}

/**
 * One stage's game API:
 * - a DynamoDB table (the store's own table data), on demand, with expiry and a stream;
 * - Cognito, signing in with Google only, and a Lambda that refuses emails not on the stage's list
 *   at sign-up and at every token;
 * - an HTTP API with the Cognito JWT authorizer on every route, throttled;
 * - the game Lambda (the actions) and the purge Lambda (removes what an expired game left behind);
 * - the turn service, on the same table.
 * Nothing is public that a token does not open: a call with no or a bad token never reaches a Lambda.
 */
export class GameApiStack extends Stack {
  readonly api: apigwv2.HttpApi;
  readonly socket: SocketApi;
  readonly table: dynamodb.Table;
  readonly turn: TurnService;
  readonly userPool: cognito.UserPool;
  readonly userPoolClient: cognito.UserPoolClient;

  constructor(scope: Construct, id: string, props: GameApiStackProps) {
    super(scope, id, props);
    const { stage } = props;
    // Sign-in return pages: the site, and dev's local page (Cognito allows plain HTTP only for localhost). The API also answers 127.0.0.1.
    const origins = [`https://${siteDomain(stage)}`, ...stage.extraOrigins];
    const corsOrigins = [...origins, ...stage.extraCorsOrigins];

    // The table: keys, indexes and expiry come from the store's own definition, so they cannot drift.
    const attribute = (name: string): dynamodb.Attribute => ({ name, type: dynamodb.AttributeType.STRING });
    this.table = new dynamodb.Table(this, "Games", {
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      // Production keeps its games recoverable and cannot be deleted by accident; dev stays disposable.
      ...(stage.name === "prod" ? { deletionProtection: true, pointInTimeRecoverySpecification: { pointInTimeRecoveryEnabled: true } } : {}),
      partitionKey: attribute(gameTable.keySchema.partitionKey),
      removalPolicy: RemovalPolicy.RETAIN,
      sortKey: attribute(gameTable.keySchema.sortKey),
      stream: dynamodb.StreamViewType[gameExpiry.streamViewType],
      timeToLiveAttribute: gameTable.ttlAttribute
    });
    for (const index of gameTable.globalSecondaryIndexes) {
      this.table.addGlobalSecondaryIndex({ indexName: index.name, partitionKey: attribute(index.partitionKey), projectionType: dynamodb.ProjectionType.ALL, sortKey: attribute(index.sortKey) });
    }

    // Sign-in: Google only, and only people on the list.
    const allowList = new lambda.Function(this, "AllowList", {
      architecture: lambda.Architecture.ARM_64,
      code: lambda.Code.fromAsset(allowListDir),
      description: "Refuses sign-ins whose email is not on this stage's allow-list",
      environment: { ALLOWED_EMAILS: props.allowedEmails.join(",") },
      handler: "handler.handler",
      logGroup: new LogGroup(this, "AllowListLogs", { retention: RetentionDays.ONE_MONTH }),
      memorySize: 128,
      runtime: lambda.Runtime.NODEJS_22_X,
      timeout: Duration.seconds(5)
    });
    this.userPool = new cognito.UserPool(this, "Players", {
      accountRecovery: cognito.AccountRecovery.NONE,
      lambdaTriggers: { preSignUp: allowList, preTokenGeneration: allowList },
      removalPolicy: RemovalPolicy.RETAIN,
      selfSignUpEnabled: false,
      signInAliases: { email: true },
      standardAttributes: { email: { required: true } }
    });
    const google = new cognito.UserPoolIdentityProviderGoogle(this, "Google", {
      // The allow-list refuses an address nobody verified, so Google's own word on it must reach the pool.
      attributeMapping: { email: cognito.ProviderAttribute.GOOGLE_EMAIL, emailVerified: cognito.ProviderAttribute.GOOGLE_EMAIL_VERIFIED },
      clientId: props.googleClientId,
      clientSecretValue: SecretValue.secretsManager(googleSecretName(stage)),
      scopes: ["openid", "email", "profile"],
      userPool: this.userPool
    });
    this.userPoolClient = this.userPool.addClient("Site", {
      accessTokenValidity: Duration.hours(1),
      authFlows: {},
      generateSecret: false,
      idTokenValidity: Duration.hours(1),
      oAuth: {
        callbackUrls: origins.flatMap((origin) => [`${origin}/`, `${origin}/assets/`]),
        flows: { authorizationCodeGrant: true },
        logoutUrls: origins.flatMap((origin) => [`${origin}/`, `${origin}/assets/`]),
        scopes: [cognito.OAuthScope.OPENID, cognito.OAuthScope.EMAIL, cognito.OAuthScope.PROFILE]
      },
      preventUserExistenceErrors: true,
      refreshTokenValidity: Duration.days(30),
      supportedIdentityProviders: [cognito.UserPoolClientIdentityProvider.GOOGLE]
    });
    this.userPoolClient.node.addDependency(google);
    const domain = this.userPool.addDomain("HostedUi", { cognitoDomain: { domainPrefix: stage.authDomainPrefix } });

    // The game Lambda: the actions. Least privilege: this table and its indexes, and random bytes.
    const game = new lambda.Function(this, "Game", {
      architecture: lambda.Architecture.ARM_64,
      code: bundled("http.ts"),
      description: "The game's public actions (one line of structured log each)",
      environment: { STAGE: stage.name, TABLE_NAME: this.table.tableName },
      handler: "index.handler",
      logGroup: new LogGroup(this, "GameLogs", { retention: RetentionDays.ONE_MONTH }),
      memorySize: 1024,
      runtime: lambda.Runtime.NODEJS_22_X,
      timeout: Duration.seconds(29)
    });
    game.addToRolePolicy(new iam.PolicyStatement({
      actions: ["dynamodb:GetItem", "dynamodb:Query", "dynamodb:PutItem", "dynamodb:UpdateItem", "dynamodb:DeleteItem", "dynamodb:ConditionCheckItem", "dynamodb:BatchWriteItem"],
      resources: [this.table.tableArn, `${this.table.tableArn}/index/*`]
    }));
    // GenerateRandom is not tied to a key: it has no resource to name.
    game.addToRolePolicy(new iam.PolicyStatement({ actions: ["kms:GenerateRandom"], resources: ["*"] }));

    // The API: a JWT authorizer on every route, so a call without a valid token costs nothing.
    this.api = new apigwv2.HttpApi(this, "Api", {
      corsPreflight: { allowHeaders: ["authorization", "content-type"], allowMethods: [apigwv2.CorsHttpMethod.POST], allowOrigins: corsOrigins, maxAge: Duration.days(1) },
      createDefaultStage: false,
      defaultAuthorizer: new HttpUserPoolAuthorizer("Players", this.userPool, { userPoolClients: [this.userPoolClient] }),
      description: `Spanish Diplomacy game API (${stage.name})`
    });
    const integration = new HttpLambdaIntegration("Game", game);
    for (const action of gameActions) this.api.addRoutes({ integration, methods: [apigwv2.HttpMethod.POST], path: `/${action}` });
    const apiStage = new apigwv2.HttpStage(this, "Stage", { autoDeploy: true, httpApi: this.api, throttle });
    // The route settings name routes, so the stage waits for every route (the API's children) to exist.
    apiStage.node.addDependency(this.api);
    (apiStage.node.defaultChild as apigwv2.CfnStage).addPropertyOverride("RouteSettings", Object.fromEntries(treatyActions.map((action) => [`POST /${action}`, { ThrottlingBurstLimit: treatyThrottle.burstLimit, ThrottlingRateLimit: treatyThrottle.rateLimit }])));

    // Purge: when DynamoDB deletes an expired game, remove everything else kept for it.
    const purgeFailures = new sqs.Queue(this, "PurgeFailures", { enforceSSL: true, retentionPeriod: Duration.days(14) });
    const purge = new lambda.Function(this, "Purge", {
      architecture: lambda.Architecture.ARM_64,
      code: bundled("purge.ts"),
      description: "Removes what an expired game left in the table",
      environment: { STAGE: stage.name, TABLE_NAME: this.table.tableName },
      handler: "index.handler",
      logGroup: new LogGroup(this, "PurgeLogs", { retention: RetentionDays.ONE_MONTH }),
      memorySize: 256,
      runtime: lambda.Runtime.NODEJS_22_X,
      timeout: Duration.minutes(1)
    });
    purge.addToRolePolicy(new iam.PolicyStatement({
      actions: ["dynamodb:GetItem", "dynamodb:Query", "dynamodb:DeleteItem", "dynamodb:BatchWriteItem"],
      resources: [this.table.tableArn, `${this.table.tableArn}/index/*`]
    }));
    purge.addEventSource(new DynamoEventSource(this.table, {
      batchSize: 10,
      // Only the deletions DynamoDB makes when a game's time is up; ours (a purge's own) do not wake it.
      filters: [lambda.FilterCriteria.filter(gameExpiry.eventFilter as unknown as Record<string, unknown>)],
      onFailure: new SqsDlq(purgeFailures),
      reportBatchItemFailures: true,
      retryAttempts: 5,
      startingPosition: lambda.StartingPosition.LATEST
    }));
    // No tags on the stream mapping, from it or from the stack (CloudFormation copies stack tags onto it):
    // tagging it needs lambda:TagResource, which the dev deploy role is not given. Every other resource keeps its tags.
    for (const key of ["project", "stage"]) Tags.of(this).remove(key, { includeResourceTypes: ["aws:cdk:stack", "AWS::Lambda::EventSourceMapping"] });

    // The push-only WebSocket. The game and turn Lambdas tell it a game changed; it holds no state.
    this.socket = new SocketApi(this, "Socket", { clientId: this.userPoolClient.userPoolClientId, stage: stage.name, tableArn: this.table.tableArn, tableName: this.table.tableName, userPool: this.userPool });
    this.socket.grantPush(game);
    // Push: StopSeat can resolve the turn inline, so the game Lambda must be able to send (it reads the same one secret).
    const vapid = { secretName: vapidSecretName(stage), subject: `https://${siteDomain(stage)}` };
    grantVapid(game, vapid);
    game.addEnvironment("SOCKET_ENDPOINT", this.socket.pushEndpoint);

    this.turn = new TurnService(this, "Turn", { socket: this.socket, stage: stage.name, tableArn: this.table.tableArn, tableName: this.table.tableName, vapid });

    new CfnOutput(this, "SocketUrl", { value: this.socket.webSocketStage.url });
    new CfnOutput(this, "ApiUrl", { value: apiStage.url });
    new CfnOutput(this, "UserPoolId", { value: this.userPool.userPoolId });
    new CfnOutput(this, "UserPoolClientId", { value: this.userPoolClient.userPoolClientId });
    new CfnOutput(this, "HostedUiDomain", { value: domain.baseUrl() });
    new CfnOutput(this, "TableName", { value: this.table.tableName });
    new CfnOutput(this, "GameFunctionName", { value: game.functionName });
  }
}
