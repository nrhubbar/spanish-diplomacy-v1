import type { FactionId } from "../../main/engine/types";
import type { ParsedRequest } from "./request";
import { StoreError } from "../store/port";
import { findGame, namedIn, shapeFor, type Found } from "./load";
import { isReply, ok, refuse } from "./reply";
import type { Caller, Deps, Reply } from "./types";
import { chatShape, currentTurn, diplomacyShape, hostReports, pastTurn } from "./view";

/** The reading actions: a game, the caller's games, a turn and the turns played. Nothing here saves. */

/**
 * The seat the caller reads as: the one named (which they must hold), else their only one. A
 * caller with several seats and none named, and the host with none, see what is public.
 */
function viewer(found: Found, factionId: FactionId | undefined): FactionId | undefined | Reply {
  if (factionId === undefined) return found.seats.length === 1 ? found.seats[0] : undefined;
  return found.seats.includes(factionId) ? factionId : refuse("not-your-seat");
}

export async function getGame(deps: Deps, caller: Caller, body: ParsedRequest<"GetGame">): Promise<Reply> {
  const found = await findGame(deps, caller, body, "show");
  if (isReply(found)) return found;
  const { record } = found;
  if (body.knownVersion === record.version) return ok({ unchanged: true, version: record.version });
  const seen = viewer(found, body.factionId);
  if (isReply(seen)) return seen;
  // A lobby has no board to treat on yet, but its table talk is readable by the seats.
  const seat = record.phase === undefined ? seen : undefined;
  const diplomacy = seat === undefined ? undefined : diplomacyShape(record, seat);
  const reports = found.actor.host && record.phase === undefined ? hostReports(record, found.seats) : [];
  return ok({
    game: {
      ...(await shapeFor(deps, found, record)),
      ...(diplomacy === undefined ? {} : { diplomacy }),
      ...(seen === undefined ? {} : { chat: chatShape(record, seen) }),
      ...(reports.length === 0 ? {} : { chatReports: reports })
    }
  });
}

export async function listGames(deps: Deps, caller: Caller, body: ParsedRequest<"ListGames">): Promise<Reply> {
  const request = body.nextToken === undefined ? {} : { nextToken: body.nextToken };
  const page = await deps.store.listGames(caller.playerId, deps.now(), request).catch((error: unknown) => {
    // A page token this store did not issue is the caller's mistake.
    if (error instanceof StoreError) return undefined;
    throw error;
  });
  if (page === undefined) return refuse("malformed");
  const looked = await Promise.all(
    page.items.map(async ({ gameId }) => {
      const found = await findGame(deps, caller, { gameId }, "show");
      return isReply(found) ? [] : [found];
    })
  );
  // Each person's name is read once for the whole page, not once per game.
  const names = await deps.store.getNames([...new Set(looked.flat().flatMap(namedIn))]);
  const games = await Promise.all(looked.flat().map((found) => shapeFor(deps, found, found.record, names)));
  return ok({ games: games.flat(), ...(page.nextToken === undefined ? {} : { nextToken: page.nextToken }) });
}

export async function getTurn(deps: Deps, caller: Caller, body: ParsedRequest<"GetTurn">): Promise<Reply> {
  const found = await findGame(deps, caller, { gameId: body.gameId }, "play");
  if (isReply(found)) return found;
  const { record } = found;
  if (record.phase === "lobby") return refuse("not-started");
  const seen = viewer(found, body.factionId);
  if (isReply(seen)) return seen;
  const current = record.state.turnNumber;
  if (body.turnNumber < 1 || body.turnNumber > current) return refuse("wrong-turn");
  const now = currentTurn(found.scenario, record, found.actor.playerId, seen);
  if (body.turnNumber === current) return ok({ turn: now });
  const turn = await deps.store.loadTurn(record.gameId, body.turnNumber);
  if (turn === undefined) return refuse("wrong-turn");
  // The report of the turn just played is shown with that turn.
  const report = now.report?.turnNumber === body.turnNumber ? { report: now.report } : {};
  return ok({ turn: { ...pastTurn(turn, seen), ...report } });
}

const pageOfTurns = 10;
const tokenOf = (from: number): string => Buffer.from(String(from), "utf8").toString("base64url");
const fromToken = (token: string): number => Number(Buffer.from(token, "base64url").toString("utf8"));

export async function listTurns(deps: Deps, caller: Caller, body: ParsedRequest<"ListTurns">): Promise<Reply> {
  const found = await findGame(deps, caller, { gameId: body.gameId }, "play");
  if (isReply(found)) return found;
  const seen = viewer(found, body.factionId);
  if (isReply(seen)) return seen;
  const from = body.nextToken === undefined ? 1 : fromToken(body.nextToken);
  if (!Number.isSafeInteger(from) || from < 1) return refuse("malformed");
  const turns = await deps.store.loadTurns(found.record.gameId, { from, limit: pageOfTurns });
  const next = from + pageOfTurns;
  return ok({
    turns: turns.map((turn) => pastTurn(turn, seen)),
    ...(found.stored.turnCount >= next ? { nextToken: tokenOf(next) } : {})
  });
}
