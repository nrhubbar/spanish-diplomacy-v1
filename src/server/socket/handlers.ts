import type { GameId, PlayerId } from "../../main/game/types";
import { describeError } from "../http/error";
import type { ServerMessage, SocketDeps, SocketLog } from "./types";

/** Who is on the other end: from the verified token at connect time, never from a message. */
export interface Peer {
  readonly connectionId: string;
  readonly playerId: PlayerId;
}

const plain = /^[A-Za-z0-9_-]{1,120}$/u;
/** A client message is `{"type":"watch","gameId":"..."}`: far shorter than this. */
export const maxMessageChars = 1024;
/** Other connections one player may already hold on a game when they watch it (several tabs and devices, not a flood). */
export const maxWatchesPerPlayer = 5;

const line = (
  deps: SocketDeps,
  action: SocketLog["action"],
  started: number,
  outcome: string,
  extra: Partial<SocketLog> = {}
): void => {
  deps.log({
    action,
    durationMs: Math.max(0, deps.now() - started),
    outcome,
    stage: deps.stage,
    time: new Date(started).toISOString(),
    ...extra
  });
};

/** `$connect` (after the authorizer let the caller in) and a refused token log one line each, with no identity. */
export function logConnect(
  deps: SocketDeps,
  action: "Authorize" | "Connect" | "Disconnect" | "Message",
  outcome: string
): void {
  line(deps, action, deps.now(), outcome);
}

/** Forgets a connection. A repeat, or a connection that never watched, is fine. */
export async function handleDisconnect(deps: SocketDeps, connectionId: string): Promise<void> {
  const started = deps.now();
  try {
    await deps.store.removeConnection(connectionId);
    line(deps, "Disconnect", started, "ok");
  } catch (error) {
    line(deps, "Disconnect", started, "error", { error: describeError(error) });
  }
}

/** Answers a connection. A failure is only noted (the client reconnects and fetches): its description, for the log line. */
const send = async (deps: SocketDeps, connectionId: string, message: ServerMessage): Promise<string | undefined> => {
  try {
    if ((await deps.post(connectionId, JSON.stringify(message))) === "gone")
      await deps.store.removeConnection(connectionId);
    return undefined;
  } catch (error) {
    return describeError(error);
  }
};

type Parsed = { readonly type: "ping" } | { readonly gameId: GameId; readonly type: "watch" } | undefined;

const parse = (raw: string | undefined): Parsed => {
  if (raw === undefined || raw.length > maxMessageChars) return undefined;
  try {
    const body: unknown = JSON.parse(raw);
    if (typeof body !== "object" || body === null) return undefined;
    const { gameId, type } = body as Record<string, unknown>;
    if (type === "ping") return { type };
    return type === "watch" && typeof gameId === "string" && plain.test(gameId)
      ? { gameId: gameId as GameId, type }
      : undefined;
  } catch {
    return undefined;
  }
};

/**
 * A client message. Only `watch` exists: it subscribes this connection to one game, if the caller
 * is its host or holds a seat. A connection watches ONE game at a time; watching another replaces
 * the first. `ping` is answered `pong`: the gateway closes a connection idle for ten minutes, so
 * a client sends one every few minutes. Everything else (bad JSON, a game that does not exist, a game the caller has no part
 * in) is answered with the same `{"type":"refused"}`, so it reveals nothing about any game.
 */
export async function handleMessage(deps: SocketDeps, peer: Peer, raw: string | undefined): Promise<void> {
  const started = deps.now();
  const message = parse(raw);
  if (message?.type === "ping") {
    const failed = await send(deps, peer.connectionId, { type: "pong" });
    line(deps, "Message", started, "ping", failed === undefined ? {} : { error: failed });
    return;
  }
  const gameId = message?.gameId;
  let outcome = "refused";
  let error: string | undefined;
  if (gameId !== undefined) {
    try {
      const game = await deps.store.loadGame(gameId, { now: started, turns: "none" });
      const allowed =
        game !== undefined &&
        (game.meta.hostId === peer.playerId ||
          Object.values(game.record.seats).some((seat) => seat.kind === "human" && seat.playerId === peer.playerId));
      const others = allowed
        ? (await deps.store.listConnections(gameId)).filter(
            (c) => c.playerId === peer.playerId && c.connectionId !== peer.connectionId
          ).length
        : 0;
      if (allowed && others < maxWatchesPerPlayer) {
        await deps.store.removeConnection(peer.connectionId);
        await deps.store.addConnection({
          connectedAt: started,
          connectionId: peer.connectionId,
          gameId,
          playerId: peer.playerId
        });
        outcome = "ok";
        error = await send(deps, peer.connectionId, {
          gameId,
          turnNumber: game.record.state.turnNumber,
          type: "watching",
          version: game.record.version
        });
      }
    } catch (thrown) {
      outcome = "error";
      error = describeError(thrown);
    }
  }
  if (outcome !== "ok") {
    const failed = await send(deps, peer.connectionId, { type: "refused" });
    error ??= failed;
  }
  line(deps, "Message", started, outcome, {
    ...(gameId !== undefined && outcome === "ok" ? { gameId } : {}),
    ...(error === undefined ? {} : { error })
  });
}
