import type { FactionId } from "../engine/types";
import type { GameReference, LobbyMessage, OnlineApi, OnlineGame, OnlineResult } from "../game/client";
import type { GameId } from "../game/types";
import { given, type Core } from "./core";
import { pageLimit } from "./history";
import type { ApiRequest, Outcome } from "./transport";
import type { Viewer } from "./view";
import { chatOf, chatOrNothing, toOnlineGame, type ChatSeen, type WireGame } from "./wire";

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
export const gameOf = (reply: { readonly game: WireGame }): OnlineGame => toOnlineGame(reply.game);

/** Waits for a game the server is still setting up (`untilReady`). */
export type Ready = (gameId: GameId) => Promise<OnlineResult<OnlineGame>>;

export function createLobby(core: Core, viewer: () => Viewer, stopWatching: () => void, ready: Ready): Lobby {
  const { held, transport } = core;

  /** A seat or start action: its answer is the game, which the open game takes in at once. */
  async function seatAction<Action extends SeatAction>(
    action: Action,
    body: ApiRequest<Action>
  ): Promise<OnlineResult<OnlineGame>> {
    let outcome: Outcome<{ readonly game: WireGame }> = await core.enqueue(() =>
      transport.call(action, body as ApiRequest<SeatAction>)
    );
    // A repeat that finds its first try already done is a success: say how the game stands.
    const repeats: readonly string[] = alreadyDone[action] ?? [];
    if (!outcome.ok && outcome.retried === true && repeats.includes(outcome.refusal.code)) {
      const now = await transport.call("GetGame", { gameId: (body as { readonly gameId: string }).gameId });
      const game = now.ok ? now.value.game : undefined;
      if (game !== undefined) outcome = { ok: true, value: { game } };
    }
    const answer = result(outcome, gameOf);
    const current = held();
    if (answer.ok && current?.game.gameId === answer.value.gameId) await viewer().adopt(current, answer.value, true);
    return answer;
  }

  /** The host's Start. Starting a lobby is the server's work after it answers: wait for the game, and show it. */
  async function start(gameId: GameId): Promise<OnlineResult<OnlineGame>> {
    const started = await seatAction("StartGame", { gameId });
    if (!started.ok || started.value.status !== "SETTING_UP") return started;
    const waited = await ready(gameId);
    const current = held();
    if (waited.ok && current?.game.gameId === gameId) await viewer().adopt(current, waited.value, true);
    return waited;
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
    const { game } = outcome.value;
    if (game === undefined) return { ok: false, refusal: { code: "bad-response" } };
    return { ok: true, value: toOnlineGame(game) };
  }

  /** Every game the player is in, all pages. A game this version cannot read is left out rather than failing the list. */
  async function list(): Promise<OnlineResult<readonly OnlineGame[]>> {
    const games: OnlineGame[] = [];
    let nextToken: string | undefined;
    for (let page = 0; page < pageLimit; page += 1) {
      const outcome = await transport.call("ListGames", nextToken === undefined ? {} : { nextToken });
      if (!outcome.ok) return { ok: false, refusal: outcome.refusal };
      // A game this version cannot read is already left out (`src/api/call.ts`).
      for (const item of outcome.value.games) games.push(toOnlineGame(item));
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
    const { game } = outcome.value;
    if (game === undefined) return { ok: false, refusal: { code: "bad-response" } };
    return { ok: true, value: linesOf(chatOrNothing(game.chat), factionId) };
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
      ? { ok: true, value: linesOf(chatOf(outcome.value.chat), factionId) }
      : { ok: false, refusal: outcome.refusal };
  }

  return {
    answerSeatRequest: (gameId, factionId, approve) => seatAction("ApproveSeat", { approve, factionId, gameId }),
    create: async ({ factionId, scenarioId, timerMinutes }) => {
      // The server answers at once and sets the game up after: wait for it to be ready.
      const made = result(
        await transport.call("CreateGame", { scenarioId, timerMinutes, ...given({ factionId }) }),
        gameOf
      );
      return made.ok && made.value.status === "SETTING_UP" ? ready(made.value.gameId) : made;
    },
    deleteGame,
    find,
    profile: async () => {
      const outcome = await transport.call("GetProfile", {});
      return result(outcome, ({ name }) => (name === undefined ? {} : { name }));
    },
    setName: async (name) =>
      result(await core.enqueue(() => transport.call("SetName", { name })), (value) => value.name),
    leaveSeat: (gameId, factionId) => seatAction("DisassociateSeat", { factionId, gameId }),
    list,
    requestSeat: (gameId, factionId, inviteCode) =>
      seatAction("RequestSeat", { factionId, gameId, ...given({ inviteCode }) }),
    start,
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
