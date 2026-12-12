import { Duration, Stack } from "aws-cdk-lib";
import * as apigwv2 from "aws-cdk-lib/aws-apigatewayv2";
import { WebSocketLambdaAuthorizer } from "aws-cdk-lib/aws-apigatewayv2-authorizers";
import { WebSocketLambdaIntegration } from "aws-cdk-lib/aws-apigatewayv2-integrations";
import type * as cognito from "aws-cdk-lib/aws-cognito";
import * as iam from "aws-cdk-lib/aws-iam";
import * as lambda from "aws-cdk-lib/aws-lambda";
import { Construct } from "constructs";
import type { LogLevel } from "./config.ts";
import { bundled, gameLambda } from "./game-lambda.ts";

export interface SocketApiProps {
  /** The Cognito app client whose tokens may connect. */
  readonly clientId: string;
  /** The Lambdas' `LOG_LEVEL`. */
  readonly logLevel: LogLevel;
  /** "dev" or "prod": the WebSocket stage is named after it, and goes to the Lambdas' log lines. */
  readonly stage: string;
  readonly tableArn: string;
  readonly tableName: string;
  readonly userPool: cognito.IUserPool;
}

/** Throttling for about 20 players: the socket carries a few messages a minute each. */
export const socketThrottle = { burstLimit: 20, rateLimit: 10 } as const;
/** New connections are rare (a few per player per session) and each runs the authorizer: 2 a second, bursts of 5. */
export const connectThrottle = { burstLimit: 5, rateLimit: 2 } as const;

/**
 * The push-only WebSocket for one stage: `wss://<id>.execute-api.<region>.amazonaws.com/<stage>?token=<Cognito token>`.
 * - `$connect` runs a Lambda authorizer (the token is read from the query string and verified against the
 *   pool's keys); with no or a bad token the gateway answers 401 and no connection exists.
 * - `$connect`, `$disconnect` and `$default` go to one Lambda that keeps the connection table
 *   (the game's own DynamoDB table) and answers `watch`.
 * - The game and turn Lambdas push through `grantPush` (`execute-api:ManageConnections` on this API's
 *   connections only) and learn the endpoint from `pushEndpoint`.
 * No access log is kept for the stage (the URL holds a token); the Lambdas log one line per event, 30 days.
 */
export class SocketApi extends Construct {
  readonly api: apigwv2.WebSocketApi;
  readonly authorizer: lambda.Function;
  readonly handler: lambda.Function;
  readonly webSocketStage: apigwv2.WebSocketStage;
  /** `https://<id>.execute-api.<region>.amazonaws.com/<stage>`, for PostToConnection. */
  readonly pushEndpoint: string;

  constructor(scope: Construct, id: string, props: SocketApiProps) {
    super(scope, id);
    const environment = { STAGE: props.stage };

    this.authorizer = gameLambda(this, "Authorizer", {
      code: bundled("authorizer.ts"),
      description: "Checks the Cognito token of a WebSocket connect (never logs it)",
      environment: { ...environment, CLIENT_ID: props.clientId, USER_POOL_ID: props.userPool.userPoolId },
      logLevel: props.logLevel,
      logsId: "AuthorizerLogs",
      memorySize: 256,
      timeout: Duration.seconds(5)
    });

    this.handler = gameLambda(this, "Handler", {
      code: bundled("socket.ts"),
      description: "WebSocket connect, disconnect and watch",
      environment: { ...environment, TABLE_NAME: props.tableName },
      logLevel: props.logLevel,
      logsId: "HandlerLogs",
      memorySize: 256,
      timeout: Duration.seconds(10)
    });
    // What the connection store does: read a game, keep and forget connections. No scans.
    this.handler.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ["dynamodb:GetItem", "dynamodb:Query", "dynamodb:PutItem", "dynamodb:DeleteItem"],
        resources: [props.tableArn, `${props.tableArn}/index/*`]
      })
    );

    const integration = new WebSocketLambdaIntegration("Handler", this.handler);
    this.api = new apigwv2.WebSocketApi(this, "Api", {
      connectRouteOptions: {
        authorizer: new WebSocketLambdaAuthorizer("Token", this.authorizer, {
          identitySource: ["route.request.querystring.token"]
        }),
        integration
      },
      defaultRouteOptions: { integration },
      description: `Spanish Diplomacy live updates (${props.stage})`,
      disconnectRouteOptions: { integration }
    });
    this.webSocketStage = new apigwv2.WebSocketStage(this, "Stage", {
      autoDeploy: true,
      stageName: props.stage,
      throttle: socketThrottle,
      webSocketApi: this.api
    });
    // Route-level override for $connect only; the other routes keep the stage's setting. No logging
    // level and no data trace are set on any route: they would write the query string, which carries the token.
    // The route settings name $connect, so the stage waits for the routes (the API's children) to exist.
    this.webSocketStage.node.addDependency(this.api);
    (this.webSocketStage.node.defaultChild as apigwv2.CfnStage).addPropertyOverride("RouteSettings", {
      $connect: { ThrottlingBurstLimit: connectThrottle.burstLimit, ThrottlingRateLimit: connectThrottle.rateLimit }
    });
    // The handler answers watch requests on this API only.
    this.grantPush(this.handler);
    this.pushEndpoint = this.webSocketStage.callbackUrl;
  }

  /** Lets a Lambda post to this API's connections on this stage, and do nothing else with it. */
  grantPush(fn: lambda.Function): void {
    fn.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ["execute-api:ManageConnections"],
        resources: [
          Stack.of(this).formatArn({
            resource: this.api.apiId,
            resourceName: `${this.webSocketStage.stageName}/POST/@connections/*`,
            service: "execute-api"
          })
        ]
      })
    );
  }
}
