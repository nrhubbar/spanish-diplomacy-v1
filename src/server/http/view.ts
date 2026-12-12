import { createHmac } from "node:crypto";
import { chatView, reportsForHost } from "../../main/engine/chat/view";
import { diplomacyView } from "../../main/engine/diplomacy/view";
import type { ChatChannel, ChatMessage, ChatMute, ChatReport, ReportReason } from "../../main/engine/types";
import type { DiplomacyState, FactionId, GameState, Scenario } from "../../main/engine/types";
import { playerView, seatsOf } from "../../main/game/projection";
import type { FactionOrders, GameRecord, PlayerId, SeatClock, TurnRecord, TurnReport } from "../../main/game/types";
import { maxReopens, outcomesSeen } from "../../main/game/service";
import type { TurnOutcome } from "../../main/engine/types";
import { turnDeadline } from "../../main/game/clock";
import { playersOf } from "../../main/game/clock";
import type { DeadlineChange, GameMeta } from "../store/port";

/**
 * Everything an API response is made of. Each shape is built field by field, so a new private
 * field on the record stays private until it is named here. Nothing here reads or copies entropy.
 */

export type ApiStatus = "ENDED" | "LOBBY" | "PLAYING" | "SETTING_UP" | "STOPPED" | "STUCK";

export interface SeatView {
  readonly factionId: string;
  readonly holder: "COMPUTER" | "OPEN" | "PERSON";
  readonly mine: boolean;
  /** A person holds it and has not ended their turn. */
  readonly planning: boolean;
  /** Lobby: the person who holds the side pressed Ready. */
  readonly ready?: true;
  /** Lobby: the person who holds the side is the host. */
  readonly host?: true;
  /** A person holds it and has chosen a display name. */
  readonly name?: string;
  /** Someone asked the host to take this computer seat (the host sees every request; others only their own). */
  readonly requested?: boolean;
  /** Mine: I have sent and may take my orders back (not past its limit, others still planning, the game has more than one person). */
  readonly reopenable?: boolean;
}

/**
 * One seat's diplomacy, as the engine's allow-list (`diplomacyView`, the one `viewFor` calls) lets it
 * be read, named here field by field: the id counters (`next`) and the salt are never in it, and a field
 * added to the state later stays private until it is listed. The seat sees: drafts it is party to
 * (its own mark only) and public drafts' public clauses, treaties in force (all clauses if a party),
 * pacts it belongs to or that are public, the public trust ledger and wars, its own intents.
 */
export type DiplomacyShape = Pick<DiplomacyState, "drafts" | "intents" | "pacts" | "treaties" | "trust" | "wars">;

export function diplomacyShape(
  record: Pick<GameRecord, "state">,
  viewer: FactionId | undefined
): DiplomacyShape | undefined {
  const seen = diplomacyView(record.state.diplomacy, viewer);
  if (seen === undefined) return undefined;
  return {
    drafts: seen.drafts,
    treaties: seen.treaties,
    ...(seen.intents === undefined ? {} : { intents: seen.intents }),
    ...(seen.pacts === undefined ? {} : { pacts: seen.pacts }),
    ...(seen.trust === undefined ? {} : { trust: seen.trust }),
    ...(seen.wars === undefined ? {} : { wars: seen.wars })
  };
}

/**
 * One seat's talk, as the engine's channel view (`chatView`, the one `viewFor` calls) lets it be read, rebuilt here field by field: the
 * channels the seat is in (the table, its pairs and groups) with their messages (an author the seat muted is left out), its own mutes and
 * its own reports. No other channel's existence, count or id; never the log of stated intentions, the tone, the truth flags or the turn's counts.
 * Always present (nothing to show is an empty view).
 */
export interface ChatShape {
  readonly channels: readonly ChatChannel[];
  readonly mutes: readonly ChatMute[];
  readonly reports: readonly ChatReport[];
}

const messageShape = (message: ChatMessage): ChatMessage => ({
  author: message.author,
  body: message.body,
  id: message.id,
  kind: message.kind,
  turn: message.turn
});

export function chatShape(record: Pick<GameRecord, "state">, viewer: FactionId): ChatShape {
  const seen = chatView(record.state.chat, viewer);
  return {
    channels: (seen?.channels ?? []).map((channel): ChatChannel => ({
      id: channel.id,
      kind: channel.kind,
      members: [...channel.members],
      messages: channel.messages.map(messageShape),
      next: channel.next
    })),
    mutes: (seen?.mutes ?? []).map((mute): ChatMute => ({ author: mute.author, by: mute.by })),
    reports: (seen?.reports ?? []).map((report): ChatReport => ({
      by: report.by,
      channel: report.channel,
      id: report.id,
      reason: report.reason,
      turn: report.turn
    }))
  };
}

/**
 * A report as the host reads it. Every report has an opaque `handle` (a keyed hash of its channel, message and reporter, made with the
 * game's own secret, so it cannot be worked out from game data) and its `turn`. The channel, reporter, message and reason come only for
 * a channel the host's own seat can read (the table, or one of that seat's pairs and groups): a host who also plays a side must not
 * learn who talks privately to whom, by id or by timing.
 */
export interface HostReport {
  readonly by?: FactionId;
  readonly channel?: string;
  readonly handle: string;
  readonly id?: string;
  readonly reason?: ReportReason;
  readonly turn: number;
}

export const reportHandle = (key: string, report: Pick<ChatReport, "by" | "channel" | "id">): string =>
  createHmac("sha256", key).update(`${report.channel}\n${report.id}\n${report.by}`).digest("hex").slice(0, 32);

export function hostReports(
  record: Pick<GameRecord, "chatKey" | "state">,
  hostSeats: readonly FactionId[]
): readonly HostReport[] {
  // Never hash without the game's secret: a record with reports but no key (which no code here makes) shows the host none, and clears none.
  if (record.chatKey === undefined) return [];
  const key = record.chatKey;
  const readable = new Set(
    [
      ...hostSeats.flatMap((seat) => chatView(record.state.chat, seat)?.channels ?? []),
      ...(chatView(record.state.chat, undefined)?.channels ?? [])
    ].map((channel) => channel.id)
  );
  return reportsForHost(record.state.chat).map((report): HostReport => {
    const handle = reportHandle(key, report);
    return readable.has(report.channel)
      ? { by: report.by, channel: report.channel, handle, id: report.id, reason: report.reason, turn: report.turn }
      : { handle, turn: report.turn };
  });
}

export interface GameShape {
  /** GetGame only, for the host, and only while a report waits: every report of the game, for review. */
  readonly chatReports?: readonly HostReport[];
  /** GetGame only, and only for a caller who holds one seat: that seat's talk. */
  readonly chat?: ChatShape;
  readonly deadline?: number;
  /** GetGame only, and only for a caller who holds one seat: that seat's diplomacy. */
  readonly diplomacy?: DiplomacyShape;
  readonly gameId: string;
  /** The caller is the host. */
  readonly host: boolean;
  /** The host's display name, when they have chosen one. */
  readonly hostName?: string;
  /** Shown to the host and to seat holders only. */
  readonly inviteCode?: string;
  /**
   * Why a STOPPED game stopped, for the client to word: `host` (paused with StopGame), `idle`
   * (nobody acted for three turns) or `needs-version` (this server lacks the game's rules; it cannot be resumed).
   */
  readonly reason?: string;
  readonly scenarioId: string;
  readonly seats: readonly SeatView[];
  readonly status: ApiStatus;
  readonly timerMinutes: number;
  readonly turnNumber: number;
  readonly version: number;
}

export function apiStatus(record: GameRecord): ApiStatus {
  if (record.status === "setting-up") return "SETTING_UP";
  if (record.status === "stuck") return "STUCK";
  if (record.status === "ended") return "ENDED";
  if (record.phase === "lobby") return "LOBBY";
  return record.status === "stopped" ? "STOPPED" : "PLAYING";
}

/**
 * The deadline to state when a turn opens (a game starts or resumes): the turn service's rule,
 * `turnDeadline`. A game of computers only has nobody to wait for, so its next turn is due now and
 * the turn service plays it.
 */
export function deadlineChange(record: GameRecord, now: number): DeadlineChange {
  if (record.status !== "planning") return "clear";
  if (playersOf(record.seats).length === 0) return { at: now, turnNumber: record.state.turnNumber };
  const at = turnDeadline(record, record.state.turnNumber, now);
  return at === undefined ? "clear" : { at, turnNumber: record.state.turnNumber };
}

/** The seat has sent, and taking its End Turn back would be accepted: others are still planning, and it has changes left. */
function canReopen(record: GameRecord, factionId: FactionId): boolean {
  const saved = record.orders[factionId];
  const open = Object.values(record.orders).some((orders) => orders?.ended === false);
  return (
    record.status === "planning" &&
    record.phase === undefined &&
    saved?.ended === true &&
    saved.timedOut === undefined &&
    open &&
    playersOf(record.seats).length > 1 &&
    (saved.reopens ?? 0) < maxReopens
  );
}

export function gameShape(
  scenario: Scenario,
  record: GameRecord,
  meta: GameMeta,
  caller: PlayerId,
  deadline?: number,
  names: Readonly<Record<string, string>> = {}
): GameShape {
  const host = meta.hostId === caller;
  const mine = seatsOf(scenario, record, caller);
  const requests = record.seatRequests ?? [];
  return {
    gameId: record.gameId,
    host,
    scenarioId: record.scenarioId,
    seats: scenario.factions.map((faction): SeatView => {
      const seat = record.seats[faction.id];
      const person = seat?.kind === "human";
      const lobby = record.phase === "lobby";
      const asked = requests.some(
        (request) => request.factionId === faction.id && (host || request.playerId === caller)
      );
      return {
        factionId: faction.id,
        holder: person ? "PERSON" : lobby ? "OPEN" : "COMPUTER",
        mine: person && seat.playerId === caller,
        planning:
          person &&
          record.status === "planning" &&
          record.phase === undefined &&
          record.orders[faction.id]?.ended === false,
        ...(person && record.ready?.includes(faction.id) === true ? { ready: true as const } : {}),
        ...(person && seat.playerId === meta.hostId ? { host: true as const } : {}),
        ...(person && names[seat.playerId] !== undefined ? { name: names[seat.playerId] } : {}),
        ...(asked ? { requested: true } : {}),
        ...(person && seat.playerId === caller && canReopen(record, faction.id) ? { reopenable: true } : {})
      };
    }),
    status: apiStatus(record),
    timerMinutes: record.timerMinutes,
    turnNumber: record.state.turnNumber,
    version: record.version,
    ...(names[meta.hostId] === undefined ? {} : { hostName: names[meta.hostId] }),
    ...(deadline === undefined ? {} : { deadline }),
    ...(record.status === "stopped" && record.stopReason !== undefined ? { reason: record.stopReason } : {}),
    ...(host || mine.length > 0 ? { inviteCode: meta.inviteCode } : {})
  };
}

export interface TurnShape {
  readonly board?: GameState;
  readonly clock?: SeatClock;
  readonly outcomes?: readonly TurnOutcome[];
  readonly orders?: { readonly orders: FactionOrders["orders"]; readonly revision: number };
  readonly planning?: boolean;
  readonly ready?: readonly string[];
  readonly report?: TurnReport;
  readonly turnNumber: number;
}

/** The turn being planned, as this caller may see it. */
export function currentTurn(
  scenario: Scenario,
  record: GameRecord,
  caller: PlayerId,
  opened: FactionId | undefined
): TurnShape {
  const view = playerView(scenario, record, caller, opened);
  return {
    board: view.state,
    planning: view.saved !== undefined && !view.saved.ended,
    ready: view.ready,
    turnNumber: record.state.turnNumber,
    ...(view.clock === undefined ? {} : { clock: view.clock }),
    ...(view.saved === undefined ? {} : { orders: { orders: view.saved.orders, revision: view.saved.revision } }),
    ...(view.report === undefined ? {} : { report: view.report })
  };
}

/** A turn already resolved: what this viewer saw happen, never its dice. */
export function pastTurn(turn: TurnRecord, viewer: FactionId | undefined): TurnShape {
  return { outcomes: outcomesSeen(turn, viewer), turnNumber: turn.turnNumber };
}
