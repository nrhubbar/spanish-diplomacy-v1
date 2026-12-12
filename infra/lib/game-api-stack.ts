import { CfnOutput, Duration, RemovalPolicy, SecretValue, Stack, type StackProps } from "aws-cdk-lib";
import * as apigwv2 from "aws-cdk-lib/aws-apigatewayv2";
import { HttpUserPoolAuthorizer } from "aws-cdk-lib/aws-apigatewayv2-authorizers";
import { HttpLambdaIntegration } from "aws-cdk-lib/aws-apigatewayv2-integrations";
import * as cognito from "aws-cdk-lib/aws-cognito";
import * as dynamodb from "aws-cdk-lib/aws-dynamodb";
import * as iam from "aws-cdk-lib/aws-iam";
import * as lambda from "aws-cdk-lib/aws-lambda";
import { DynamoEventSource, SqsDlq } from "aws-cdk-lib/aws-lambda-event-sources";
import * as sqs from "aws-cdk-lib/aws-sqs";
import type { Construct } from "constructs";
import { googleSecretName, siteDomain, vapidSecretName, type StageConfig } from "./config.ts";
import { bundled, gameLambda } from "./game-lambda.ts";
import { Jobs } from "./jobs.ts";
import { SocketApi } from "./socket-stack.ts";
import { grantVapid, TurnService } from "./turn-stack.ts";
import { actionNames, type ActionName } from "../../src/server/http/types.ts";
import { gameExpiry, gameTable } from "../../src/server/store/table.ts";

export interface GameApiStackProps extends StackProps {
  /** Emails allowed to sign in (a deploy parameter, never in the repository). Empty admits nobody. */
  readonly allowedEmails: readonly string[];
  /** Public id of the Google OAuth client Cognito uses. */
  readonly googleClientId: string;
  readonly stage: StageConfig;
}

/** Throttling for about 20 players: 10 calls a second sustained, bursts of 20. Refused calls are free. */
export const throttle = { burstLimit: 20, rateLimit: 10 } as const;

/**
 * Treaty drafts and agreements, talk and advice: they write the game (all but the advice) and are chatty
 * while people negotiate, so each route has a limit of its own, by name, so a new talk action gets it too.
 */
export const isTalkAction = (action: ActionName): boolean => /Draft$|Agreement$|WarCase$|^Chat|^Advise/u.test(action);
export const talkActions: readonly ActionName[] = actionNames.filter(isTalkAction);

/**
 * 5 calls a second, bursts of 10, per talk route. HTTP API route limits apply per route and across ALL
 * players, not per player, and each route also has the stage's 10 a second. So these routes do not take
 * End Turn's budget: they add Lambda load on top of it, and one adversarial player can use up MarkDraft's
 * 5 a second for every game (the cap of 60 accepted commands a turn per seat bounds writes, not these
 * calls). A per-player limit (a counter keyed by the token's subject) is worth building if that is ever
 * seen: the numbers here are for about 20 players and a handful of games.
 */
export const talkThrottle = { burstLimit: 10, rateLimit: 5 } as const;

const allowListDir = new URL("../lambda/allow-list", import.meta.url).pathname;

/**
 * The table's one stream serves two readers: the purge (`gameExpiry`, which needs the old image of an
 * expired game) and the job pipe (the new image of a job item). So it carries both.
 */
export const streamViewType = dynamodb.StreamViewType.NEW_AND_OLD_IMAGES;

/** What the game Lambda does with the table: the store's reads and writes, no scans, no table management. */
const gameTableActions = [
  "dynamodb:GetItem",
  "dynamodb:Query",
  "dynamodb:PutItem",
  "dynamodb:UpdateItem",
  "dynamodb:DeleteItem",
  "dynamodb:ConditionCheckItem",
  "dynamodb:BatchWriteItem"
];
const purgeTableActions = ["dynamodb:GetItem", "dynamodb:Query", "dynamodb:DeleteItem", "dynamodb:BatchWriteItem"];

/**
 * One stage's game API:
 * - a DynamoDB table (the store's own table data), on demand, with expiry and a stream;
 * - Cognito, signing in with Google only, and a Lambda that refuses emails not on the stage's list
 *   at sign-up and at every token;
 * - an HTTP API with the Cognito JWT authorizer on every route, throttled;
 * - the game Lambda (the actions) and the purge Lambda (removes what an expired game left behind);
 * - the push-only WebSocket and the turn service, on the same table;
 * - the job path (jobs.ts): the table's stream, through an EventBridge Pipe, to a Step Functions state
 *   machine that runs the worker Lambda. The game Lambda only writes job items; it cannot reach either.
 * Nothing is public that a token does not open: a call with no or a bad token never reaches a Lambda.
 * Every construct is a direct child of the stack under its original id: the table, pool and log
 * groups are retained, so a moved id would orphan them (test/logical-ids.test.ts).
 */
export class GameApiStack extends Stack {
  readonly api: apigwv2.HttpApi;
  readonly apiStage: apigwv2.HttpStage;
  readonly game: lambda.Function;
  readonly jobs: Jobs;
  readonly purge: lambda.Function;
  readonly purgeFailures: sqs.Queue;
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

    this.table = this.gameTable(stage);
    const signIn = this.signIn(props, origins);
    this.userPool = signIn.pool;
    this.userPoolClient = signIn.client;
    this.game = this.gameFunction(stage);
    this.api = this.httpApi(stage, [...origins, ...stage.extraCorsOrigins]);
    this.apiStage = this.httpStage();
    this.purgeFailures = new sqs.Queue(this, "PurgeFailures", { enforceSSL: true, retentionPeriod: Duration.days(14) });
    this.purge = this.purgeFunction(stage, this.purgeFailures);

    // The push-only WebSocket. The game and turn Lambdas tell it a game changed; it holds no state.
    this.socket = new SocketApi(this, "Socket", {
      clientId: this.userPoolClient.userPoolClientId,
      logLevel: stage.logLevel,
      stage: stage.name,
      tableArn: this.table.tableArn,
      tableName: this.table.tableName,
      userPool: this.userPool
    });
    this.socket.grantPush(this.game);
    // Push: StopSeat can resolve the turn inline, so the game Lambda must be able to send (it reads the same one secret).
    const vapid = { secretName: vapidSecretName(stage), subject: `https://${siteDomain(stage)}` };
    grantVapid(this.game, vapid);
    this.game.addEnvironment("SOCKET_ENDPOINT", this.socket.pushEndpoint);
    this.turn = new TurnService(this, "Turn", {
      logLevel: stage.logLevel,
      socket: this.socket,
      stage: stage.name,
      tableArn: this.table.tableArn,
      tableName: this.table.tableName,
      vapid
    });
    this.jobs = new Jobs(this, "Jobs", { socket: this.socket, stage, table: this.table, vapid });

    this.outputs(signIn.domain);
  }

  /** The table: keys, indexes and expiry come from the store's own definition, so they cannot drift. */
  private gameTable(stage: StageConfig): dynamodb.Table {
    const attribute = (name: string): dynamodb.Attribute => ({ name, type: dynamodb.AttributeType.STRING });
    const table = new dynamodb.Table(this, "Games", {
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      // Production keeps its games recoverable and cannot be deleted by accident; dev stays disposable.
      ...(stage.name === "prod"
        ? { deletionProtection: true, pointInTimeRecoverySpecification: { pointInTimeRecoveryEnabled: true } }
        : {}),
      partitionKey: attribute(gameTable.keySchema.partitionKey),
      removalPolicy: RemovalPolicy.RETAIN,
      sortKey: attribute(gameTable.keySchema.sortKey),
      // Both images: the purge reads an expired game's old image, the job pipe a new job item's new image.
      stream: streamViewType,
      timeToLiveAttribute: gameTable.ttlAttribute
    });
    for (const index of gameTable.globalSecondaryIndexes)
      table.addGlobalSecondaryIndex({
        indexName: index.name,
        partitionKey: attribute(index.partitionKey),
        projectionType: dynamodb.ProjectionType.ALL,
        sortKey: attribute(index.sortKey)
      });
    return table;
  }

  /** Sign-in: Google only, and only people on the list. */
  private signIn(
    props: GameApiStackProps,
    origins: readonly string[]
  ): { client: cognito.UserPoolClient; domain: cognito.UserPoolDomain; pool: cognito.UserPool } {
    const allowList = gameLambda(this, "AllowList", {
      code: lambda.Code.fromAsset(allowListDir),
      description: "Refuses sign-ins whose email is not on this stage's allow-list",
      environment: { ALLOWED_EMAILS: props.allowedEmails.join(",") },
      handler: "handler.handler",
      logLevel: props.stage.logLevel,
      logsId: "AllowListLogs",
      memorySize: 128,
      timeout: Duration.seconds(5)
    });
    const pool = new cognito.UserPool(this, "Players", {
      accountRecovery: cognito.AccountRecovery.NONE,
      lambdaTriggers: { preSignUp: allowList, preTokenGeneration: allowList },
      removalPolicy: RemovalPolicy.RETAIN,
      selfSignUpEnabled: false,
      signInAliases: { email: true },
      standardAttributes: { email: { required: true } }
    });
    const google = new cognito.UserPoolIdentityProviderGoogle(this, "Google", {
      // The allow-list refuses an address nobody verified, so Google's own word on it must reach the pool.
      attributeMapping: {
        email: cognito.ProviderAttribute.GOOGLE_EMAIL,
        emailVerified: cognito.ProviderAttribute.GOOGLE_EMAIL_VERIFIED
      },
      clientId: props.googleClientId,
      clientSecretValue: SecretValue.secretsManager(googleSecretName(props.stage)),
      scopes: ["openid", "email", "profile"],
      userPool: pool
    });
    const returnPages = origins.flatMap((origin) => [`${origin}/`, `${origin}/assets/`]);
    const client = pool.addClient("Site", {
      accessTokenValidity: Duration.hours(1),
      authFlows: {},
      generateSecret: false,
      idTokenValidity: Duration.hours(1),
      oAuth: {
        callbackUrls: returnPages,
        flows: { authorizationCodeGrant: true },
        logoutUrls: returnPages,
        scopes: [cognito.OAuthScope.OPENID, cognito.OAuthScope.EMAIL, cognito.OAuthScope.PROFILE]
      },
      preventUserExistenceErrors: true,
      refreshTokenValidity: Duration.days(30),
      supportedIdentityProviders: [cognito.UserPoolClientIdentityProvider.GOOGLE]
    });
    client.node.addDependency(google);
    const domain = pool.addDomain("HostedUi", { cognitoDomain: { domainPrefix: props.stage.authDomainPrefix } });
    return { client, domain, pool };
  }

  /** The game Lambda: the actions. Least privilege: this table and its indexes, and random bytes. */
  private gameFunction(stage: StageConfig): lambda.Function {
    const game = gameLambda(this, "Game", {
      code: bundled("http.ts"),
      description: "The game's public actions (one line of structured log each)",
      environment: { STAGE: stage.name, TABLE_NAME: this.table.tableName },
      logLevel: stage.logLevel,
      logsId: "GameLogs",
      memorySize: 1024,
      timeout: Duration.seconds(29)
    });
    game.addToRolePolicy(
      new iam.PolicyStatement({
        actions: gameTableActions,
        resources: [this.table.tableArn, `${this.table.tableArn}/index/*`]
      })
    );
    // GenerateRandom is not tied to a key: it has no resource to name.
    game.addToRolePolicy(new iam.PolicyStatement({ actions: ["kms:GenerateRandom"], resources: ["*"] }));
    return game;
  }

  /** The API: one `POST /<Action>` route per action, a JWT authorizer on every route, so a call without a valid token costs nothing. */
  private httpApi(stage: StageConfig, corsOrigins: readonly string[]): apigwv2.HttpApi {
    const api = new apigwv2.HttpApi(this, "Api", {
      corsPreflight: {
        allowHeaders: ["authorization", "content-type"],
        allowMethods: [apigwv2.CorsHttpMethod.POST],
        allowOrigins: [...corsOrigins],
        maxAge: Duration.days(1)
      },
      createDefaultStage: false,
      defaultAuthorizer: new HttpUserPoolAuthorizer("Players", this.userPool, {
        userPoolClients: [this.userPoolClient]
      }),
      description: `Spanish Diplomacy game API (${stage.name})`
    });
    const integration = new HttpLambdaIntegration("Game", this.game);
    // The shared integration takes its logical id from the first route that uses it: CreateGame's, as deployed.
    const first = (action: ActionName): number => (action === "CreateGame" ? 0 : 1);
    for (const action of [...actionNames].sort((a, b) => first(a) - first(b)))
      api.addRoutes({ integration, methods: [apigwv2.HttpMethod.POST], path: `/${action}` });
    return api;
  }

  /** The stage, throttled as a whole and per talk route. */
  private httpStage(): apigwv2.HttpStage {
    const apiStage = new apigwv2.HttpStage(this, "Stage", { autoDeploy: true, httpApi: this.api, throttle });
    // The route settings name routes, so the stage waits for every route (the API's children) to exist.
    apiStage.node.addDependency(this.api);
    const perRoute = { ThrottlingBurstLimit: talkThrottle.burstLimit, ThrottlingRateLimit: talkThrottle.rateLimit };
    (apiStage.node.defaultChild as apigwv2.CfnStage).addPropertyOverride(
      "RouteSettings",
      Object.fromEntries(talkActions.map((action) => [`POST /${action}`, perRoute]))
    );
    return apiStage;
  }

  /** Purge: when DynamoDB deletes an expired game, remove everything else kept for it. */
  private purgeFunction(stage: StageConfig, failures: sqs.Queue): lambda.Function {
    const purge = gameLambda(this, "Purge", {
      code: bundled("purge.ts"),
      description: "Removes what an expired game left in the table",
      environment: { STAGE: stage.name, TABLE_NAME: this.table.tableName },
      logLevel: stage.logLevel,
      logsId: "PurgeLogs",
      memorySize: 256,
      timeout: Duration.minutes(1)
    });
    purge.addToRolePolicy(
      new iam.PolicyStatement({
        actions: purgeTableActions,
        resources: [this.table.tableArn, `${this.table.tableArn}/index/*`]
      })
    );
    purge.addEventSource(
      new DynamoEventSource(this.table, {
        batchSize: 10,
        // Only the deletions DynamoDB makes when a game's time is up; ours (a purge's own) do not wake it.
        filters: [lambda.FilterCriteria.filter(gameExpiry.eventFilter as unknown as Record<string, unknown>)],
        onFailure: new SqsDlq(failures),
        reportBatchItemFailures: true,
        retryAttempts: 5,
        startingPosition: lambda.StartingPosition.LATEST
      })
    );
    return purge;
  }

  /**
   * What the site needs for online play, served as its /config.json (static-site-stack.ts). The sign-in
   * domain is a bare host: the client adds the scheme (`remote/cognito.ts`).
   */
  siteConfig(stage: StageConfig): Record<string, string> {
    return {
      VITE_API_URL: this.apiStage.url,
      VITE_AUTH_CLIENT_ID: this.userPoolClient.userPoolClientId,
      VITE_AUTH_DOMAIN: `${stage.authDomainPrefix}.auth.${this.region}.amazoncognito.com`,
      VITE_SOCKET_URL: this.socket.webSocketStage.url
    };
  }

  private outputs(domain: cognito.UserPoolDomain): void {
    new CfnOutput(this, "SocketUrl", { value: this.socket.webSocketStage.url });
    new CfnOutput(this, "ApiUrl", { value: this.apiStage.url });
    new CfnOutput(this, "UserPoolId", { value: this.userPool.userPoolId });
    new CfnOutput(this, "UserPoolClientId", { value: this.userPoolClient.userPoolClientId });
    new CfnOutput(this, "HostedUiDomain", { value: domain.baseUrl() });
    new CfnOutput(this, "TableName", { value: this.table.tableName });
    new CfnOutput(this, "GameFunctionName", { value: this.game.functionName });
    new CfnOutput(this, "JobStateMachineArn", { value: this.jobs.stateMachine.stateMachineArn });
  }
}
