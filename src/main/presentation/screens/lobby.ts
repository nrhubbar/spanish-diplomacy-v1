import type { FactionId } from "../../engine/types";

/** The parts of an online seat the lobby reads (`Seat` has them). */
interface Seat {
  readonly factionId: FactionId;
  readonly holder: "COMPUTER" | "OPEN" | "PERSON";
  readonly host: boolean;
  readonly mine: boolean;
  readonly ready: boolean;
}
/** The parts of an online game the lobby reads (`Lobby` has them). */
interface Lobby {
  readonly seats: readonly Seat[];
}
/** One line of the table's talk (`Line` has these). */
interface Line {
  readonly id: string;
  readonly mine: boolean;
}

/** What the status chip of a side says: the host, ready or not, or nothing (open). */
export type SeatStatus = "host" | "not-ready" | "open" | "ready" | "you";

export interface LobbyRow {
  readonly factionId: FactionId;
  /** Leave is offered: the side is mine. */
  readonly leave: boolean;
  readonly status: SeatStatus;
  /** Take is offered: the side is open and I hold none (a take) or one (a switch). */
  readonly take: boolean;
  readonly who: "open" | "player" | "you";
}

const heldBy = (seat: Seat | undefined): boolean => seat?.holder === "PERSON";

/** One row per faction, in the scenario's order. */
export function lobbyRows(game: Lobby, factions: readonly FactionId[]): readonly LobbyRow[] {
  const mine = game.seats.filter((seat) => seat.mine).length;
  return factions.map((factionId): LobbyRow => {
    const seat = game.seats.find((candidate) => candidate.factionId === factionId);
    const person = heldBy(seat);
    return {
      factionId,
      leave: seat?.mine === true,
      status: !person ? "open" : seat?.host === true ? "host" : seat?.ready === true ? "ready" : "not-ready",
      take: seat?.holder === "OPEN" && mine <= 1,
      who: seat?.mine === true ? "you" : person ? "player" : "open"
    };
  });
}

/** Start is open once every person but the host is ready; `waiting` counts those who are not. */
export function startState(game: Lobby): { readonly enabled: boolean; readonly waiting: number } {
  const waiting = game.seats.filter((seat) => heldBy(seat) && !seat.host && !seat.ready).length;
  return { enabled: waiting === 0, waiting };
}

/** The lines after the last one seen that others wrote. Ids are counters, compared as numbers. */
export function unreadCount(messages: readonly Line[], seenId: string | undefined): number {
  const seen = seenId === undefined ? -Infinity : Number(seenId);
  return messages.filter((message) => !message.mine && Number(message.id) > seen).length;
}

/** The newest line's id, or nothing for an empty table. */
export function newestId(messages: readonly Line[]): string | undefined {
  return messages.reduce<Line | undefined>(
    (best, message) => (best === undefined || Number(message.id) > Number(best.id) ? message : best),
    undefined
  )?.id;
}
