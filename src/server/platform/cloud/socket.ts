import type { SocketPlatform } from "../../app/ports";
import { cloudParts, type CloudEnv, type Given } from "./parts";

export { authorizerAdapter, socketAdapter } from "./events";

/** The platform of the authorizer and socket Lambdas: tokens, the table, the poster, the log and the clock, and nothing of the game's rules. */
export function cloudSocket(env: CloudEnv = process.env, given: Given = {}): SocketPlatform {
  const { clock, log, settings, sockets, store, tokens } = cloudParts(env, given);
  return { clock, log, settings: { stage: settings.stage }, sockets, store, tokens };
}
