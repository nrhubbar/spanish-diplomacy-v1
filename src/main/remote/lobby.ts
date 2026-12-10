import type { ApiRequest } from "../game/api";
import type { FactionId } from "../engine/types";
import type { GameReference, LobbyMessage, OnlineApi, OnlineGame, OnlineResult } from "../game/client";
import type { GameId } from "../game/types";
import { given, type Core } from "./core";
import { pageLimit } from "./history";
import type { Outcome } from "./transport";
import type { Viewer } from "./view";
import { gameSchema, toOnlineGame, type ChatSeen } from "./wire";

/**
 * The lobby's calls: making, finding, listing and deleting games, and taking, leaving, asking for
 * and granting seats. A call that answers with the game hands it to the open game at once.
 */

export type Lobby = Omit<OnlineApi, "close" | "hasUnsaved" | "open" | "subscribeGame" | "subscribeUnsaved">;

type SeatAction = "ApproveSeat" | "AssociateSeat" | "DisassociateSeat" | "ReadySeat" | "RequestSeat" | "StartGame";

/** What a repeated call may answer when its first try had already done the thing. */
const alreadyDone: Readonly<Partial<Record<SeatAction, readonly string[]>>> = {
  ApproveSeat: ["no-request"],
  RequestSeat: ["request-pending"]
};

const result = <T, U>(outcome: Outcome<T>, pick: (value: T) => U): OnlineResult<U> =>
  outcome.ok ? { ok: true, value: pick(outcome.value) } : { ok: false, refusal: outcome.refusal };
export const gameOf = (reply: { readonly game: Parameters<typeof toOnlineGame>[0] }): OnlineGame =>
  toOnlineGame(reply.game);

export function createLobby(core: Core, viewer: () => Viewer, stopWatching: () => void): Lobby {
  const { held, transport } = core;

  /** A seat or start action: its answer is the game, which the open game takes in at once. */
  async function seatAction<Action extends SeatAction>(
    action: Action,
    body: ApiRequest<Action>
  ): Promise<OnlineResult<OnlineGame>> {
    let outcome: Outcome<{ readonly game: Parameters<typeof toOnlineGame>[0] }> = await core.enqueue(() =>
      transport.call(action, body)
    );
    // A repeat that finds its first try already done is a success: say how the game stands.
    const repeats: readonly string[] = alreadyDone[action] ?? [];
    if (!outcome.ok && outcome.retried === true && repeats.includes(outcome.refusal.code)) {
      const now = await transport.call("GetGame", { gameId: body.gameId });
      if (now.ok && !("unchanged" in now.value)) outcome = { ok: true, value: { game: now.value.game } };
    }
    const answer = result(outcome, gameOf);
    const current = held();
    if (answer.ok && current?.game.gameId === answer.value.gameId) await viewer().adopt(current, answer.value, true);
    return answer;
  }

  async function deleteGame(gameId: GameId): Promise<OnlineResult<GameId>> {
    const outcome = await transport.call("DeleteGame", { gameId });
    // A repeat that finds the game gone has done what was asked.
    const gone = !outcome.ok && outcome.retried === true && outcome.refusal.code === "unknown-game";
    if ((outcome.ok || gone) && held()?.game.gameId === gameId) stopWatching();
    return gone ? { ok: true, value: gameId } : result(outcome, (value) => value.gameId as GameId);
  }

  async function find(reference: GameReference): Promise<OnlineResult<OnlineGame>> {
    const outcome = await transport.call("GetGame", reference);
    if (!outcome.ok) return { ok: false, refusal: outcome.refusal };
    if ("unchanged" in outcome.value) return { ok: false, refusal: { code: "bad-response" } };
    return { ok: true, value: gameOf(outcome.value) };
  }

  /** Every game the player is in, all pages. A game this version cannot read is left out rather than failing the list. */
  async function list(): Promise<OnlineResult<readonly OnlineGame[]>> {
    const games: OnlineGame[] = [];
    let nextToken: string | undefined;
    for (let page = 0; page < pageLimit; page += 1) {
      const outcome = await transport.call("ListGames", nextToken === undefined ? {} : { nextToken });
      if (!outcome.ok) return { ok: false, refusal: outcome.refusal };
      for (const item of outcome.value.games) {
        const parsed = gameSchema.safeParse(item);
        if (parsed.success) games.push(toOnlineGame(parsed.data));
      }
      nextToken = outcome.value.nextToken;
      if (nextToken === undefined) break;
    }
    return { ok: true, value: games };
  }

  /** The table's spoken lines of one seat's talk, oldest first. A game with no talk yet has none. */
  const linesOf = (chat: ChatSeen | undefined, factionId: FactionId): readonly LobbyMessage[] =>
    (chat?.channels.find((channel) => channel.kind === "table")?.messages ?? []).flatMap((message) =>
      message.kind === "say" && typeof message.body === "string"
        ? [{ author: message.author, id: message.id, mine: message.author === factionId, text: message.body }]
        : []
    );

  async function lobbyChat(gameId: GameId, factionId: FactionId): Promise<OnlineResult<readonly LobbyMessage[]>> {
    const outcome = await transport.call("GetGame", { gameId, factionId });
    if (!outcome.ok) return { ok: false, refusal: outcome.refusal };
    if ("unchanged" in outcome.value) return { ok: false, refusal: { code: "bad-response" } };
    return { ok: true, value: linesOf(outcome.value.game.chat, factionId) };
  }

  async function sayInLobby(
    gameId: GameId,
    factionId: FactionId,
    turnNumber: number,
    text: string
  ): Promise<OnlineResult<readonly LobbyMessage[]>> {
    const requestId = Array.from({ length: 4 }, () => Math.floor(core.random() * 2 ** 32).toString(36)).join("");
    const outcome = await core.enqueue(() =>
      transport.call("ChatSay", { channel: "table", factionId, gameId, requestId, text, turnNumber })
    );
    return outcome.ok
      ? { ok: true, value: linesOf(outcome.value.chat, factionId) }
      : { ok: false, refusal: outcome.refusal };
  }

  return {
    answerSeatRequest: (gameId, factionId, approve) => seatAction("ApproveSeat", { approve, factionId, gameId }),
    create: async ({ factionId, scenarioId, timerMinutes }) =>
      result(await transport.call("CreateGame", { scenarioId, timerMinutes, ...given({ factionId }) }), gameOf),
    deleteGame,
    find,
    leaveSeat: (gameId, factionId) => seatAction("DisassociateSeat", { factionId, gameId }),
    list,
    requestSeat: (gameId, factionId, inviteCode) =>
      seatAction("RequestSeat", { factionId, gameId, ...given({ inviteCode }) }),
    start: (gameId) => seatAction("StartGame", { gameId }),
    lobbyChat,
    sayInLobby,
    setReady: (gameId, ready) => seatAction("ReadySeat", { gameId, ready }),
    takeSeat: (gameId, factionId, inviteCode, options) =>
      seatAction("AssociateSeat", {
        factionId,
        gameId,
        ...given({ inviteCode }),
        ...(options?.move === true ? { move: true as const } : {})
      })
  };
}
