import type { AuthorizerPlatform, SocketPlatform } from "../../app/ports";
import { basics, cognitoTokens, socketPoster, tableParts, type CloudEnv, type Given } from "./parts";

export { authorizerAdapter, socketAdapter } from "./events";

/** The socket Lambda's platform: the table, the poster, the log and the clock, and nothing of the game's rules. */
export function cloudSocket(env: CloudEnv = process.env, given: Given = {}): SocketPlatform {
  const { clock, log, stage } = basics(env);
  const { store } = tableParts(env, given, log);
  return { clock, log, settings: { stage }, sockets: socketPoster(undefined, given), store };
}

/** The authorizer Lambda's platform: the token verifier, the log and the clock. No table. */
export function cloudAuthorizer(env: CloudEnv = process.env, given: Given = {}): AuthorizerPlatform {
  const { clock, log, stage } = basics(env);
  return { clock, log, settings: { stage }, tokens: cognitoTokens(env, given, clock) };
}
