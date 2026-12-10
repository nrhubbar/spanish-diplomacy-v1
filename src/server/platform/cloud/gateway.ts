import {
  ApiGatewayManagementApiClient,
  GoneException,
  PostToConnectionCommand
} from "@aws-sdk/client-apigatewaymanagementapi";
import type { PostResult, SocketPoster } from "../../app/ports";

/** One attempt, short timeouts: a push that cannot be delivered within a second is dropped (the fan-out has a one-second bound of its own); clients fetch again. */
const clientOptions = { maxAttempts: 1, requestHandler: { connectionTimeout: 500, requestTimeout: 1000 } } as const;

/**
 * PostToConnection for one WebSocket API stage. `endpoint` is `https://<api id>.execute-api.<region>.amazonaws.com/<stage>`.
 * A 410 means the client is gone.
 */
export function gatewayPost(
  endpoint: string,
  client: Pick<ApiGatewayManagementApiClient, "send"> = new ApiGatewayManagementApiClient({
    ...clientOptions,
    endpoint
  })
): (connectionId: string, data: string) => Promise<PostResult> {
  return async (connectionId, data) => {
    try {
      await client.send(new PostToConnectionCommand({ ConnectionId: connectionId, Data: Buffer.from(data, "utf8") }));
      return "ok";
    } catch (error) {
      if (
        error instanceof GoneException ||
        (error as { $metadata?: { httpStatusCode?: number } } | null)?.$metadata?.httpStatusCode === 410
      )
        return "gone";
      throw error;
    }
  };
}

/**
 * The socket port for the cloud. `via` is the endpoint of the API a call came in on (the socket
 * Lambda reads it from its event); without it, the stack's own `SOCKET_ENDPOINT`. One client per endpoint.
 */
export function gatewayPoster(
  defaultEndpoint: string | undefined,
  make: (endpoint: string) => ReturnType<typeof gatewayPost> = (endpoint) => gatewayPost(endpoint)
): SocketPoster {
  const posters = new Map<string, ReturnType<typeof gatewayPost>>();
  return {
    post: (connectionId, data, via) => {
      const endpoint = via ?? defaultEndpoint;
      if (endpoint === undefined) return Promise.reject(new Error("No socket endpoint to post to."));
      let post = posters.get(endpoint);
      if (post === undefined) {
        post = make(endpoint);
        posters.set(endpoint, post);
      }
      return post(connectionId, data);
    }
  };
}
