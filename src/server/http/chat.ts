import { tableId } from "../../main/engine/chat/state";
import type { ChatState, FactionId } from "../../main/engine/types";
import type { ParsedRequest } from "../../main/game/api";
import { parseCommand } from "../../main/game/commandSchema";
import { notPlaying, sayInLobby, type OnlineRefusalCode } from "../../main/game/online";
import { seatsOf } from "../../main/game/projection";
import { applyCommand } from "../../main/game/service";
import type { ChatCommandActs, GameRecord, GameRefusal, PlayerCommand, PlayerId } from "../../main/game/types";
import { lateFor, mutate, unusedEntropy, type Decision, type Found, type Push } from "./load";
import { canonical, ok, refuse } from "./reply";
import { holders } from "./treaties";
import type { Caller, Deps, Reply } from "./types";
import { chatShape, hostReports, reportHandle } from "./view";

/**
 * The talk actions: a message, a question, a new group, a mute, a report and (the host alone) the clearing of a report, through the same
 * game service a local game uses (`applyCommand`), saved with the version it loaded and redone from a fresh load on a lost race. They are
 * not orders: they change the chat of the board being planned on at once, and a seat that has ended its turn cannot talk (`turn-ended`),
 * as after the deadline (`deadline-passed`).
 *
 * What the caller may know (decided here, tested in `chat.test.ts` and the integration suites):
 * - Replies carry only that seat's own chat view (`chatShape`, over the engine's `chatView`) and the engine's refusal code. The engine
 *   answers a post to a group the seat is not in exactly as it answers one to a group that does not exist (`bad-channel`); nothing here adds a difference.
 *   (A pair's name is made of two sides' ids, so a pair always "exists": `not-a-member` for a pair the seat is not in tells nothing.)
 * - Pushes (`chat`) go to the players whose own chat view changed (and the host when the reports it reads changed) and to no one else.
 *   A computer's answer is part of its question's change. The game version rises with every accepted command (and every seat's order save),
 *   which says that something happened and not where.
 * - A talk command is NOT acting: a game where people only talk still counts as idle (`chatActs` is not read by the idle count).
 * - The record keeps `chatActs` (counts and request ids), never in a view; the log line of an action has the code and the ids and never a word of text.
 */

/** Talk commands one seat may have accepted in one turn (the chat rules' own limits come first; this bounds what they do not, such as a mute and its undo again and again). */
export const maxChatCommands = 60;
/** Request ids kept per seat: a retry is a repeat of one of the latest few. */
const keptRequests = 4;

/** What a talk command can be refused for: the game service's reason, or the lobby's own. */
type Why = GameRefusal | { readonly code: OnlineRefusalCode };

/** `bad-chat` carries the engine's reason in `refusal`; every other code is the service's own. */
function refusal(why: Why): Reply {
  return "refusal" in why && why.code === "bad-chat" ? refuse("bad-chat", why.refusal) : refuse(why.code);
}

const actsOf = (record: GameRecord): ChatCommandActs =>
  record.chatActs?.turn === record.state.turnNumber ? record.chatActs : { by: {}, turn: record.state.turnNumber };

const sameChat = (a: ChatState | undefined, b: ChatState | undefined): boolean => canonical(a) === canonical(b);

/**
 * Who is told: exactly the players whose own view of the talk changed (the view they would be sent, compared before and after: the
 * members of a channel for a message, an answer or a group; the muter; the reporter; whoever the table is) and the host when the
 * reports it can read changed (in full for what its own seat may read, else an opaque handle and the turn). A seat that is not a member of a channel sees no change, so it is told nothing and learns nothing by timing.
 */
function pushOf(before: GameRecord, after: GameRecord, host: PlayerId, hostSeats: readonly FactionId[]): Push {
  const seen = (record: GameRecord, id: FactionId): string => JSON.stringify(chatShape(record, id));
  const changed = (Object.keys(after.seats) as FactionId[]).filter((id) => seen(before, id) !== seen(after, id));
  const reports = JSON.stringify(hostReports(before, hostSeats)) !== JSON.stringify(hostReports(after, hostSeats));
  return { kind: "chat", to: [...new Set([...holders(after, changed), ...(reports ? [host] : [])])] };
}

/** A group among the seat's own channels with exactly these members (the engine says `group-exists` only for a group the sender is in). */
function groupOf(record: GameRecord, factionId: FactionId, members: readonly string[]): string | undefined {
  const wanted = [...new Set(members)].sort();
  return chatShape(record, factionId).channels.find(
    (channel) => channel.kind === "group" && canonical([...channel.members].sort()) === canonical(wanted)
  )?.id;
}

/** The game's secret for report handles: 32 fresh bytes (the same guard as the one a new game draws under). */
async function newKey(deps: Deps): Promise<string> {
  const bytes = await deps.entropy();
  if (bytes.length < 64) throw new Error("The entropy source returned fewer than 64 bytes.");
  return Buffer.from(bytes.slice(0, 32)).toString("hex");
}

type TalkRequest = ParsedRequest<"ChatAsk" | "ChatMute" | "ChatOpenGroup" | "ChatReport" | "ChatSay">;
type TalkCommand = Extract<
  PlayerCommand,
  { kind: "chat-ask" | "chat-mute" | "chat-open-group" | "chat-report" | "chat-say" }
>;

const talkKinds: ReadonlySet<PlayerCommand["kind"]> = new Set([
  "chat-ask",
  "chat-mute",
  "chat-open-group",
  "chat-report",
  "chat-say"
]);
const isTalk = (command: PlayerCommand): command is TalkCommand => talkKinds.has(command.kind);

const seatOf = (body: TalkRequest) => ({ factionId: body.factionId, turnNumber: body.turnNumber });
/** Request ids are kept per kind of command, so an ask is never taken for a say that used the same id. */
const requestOf = (action: "ChatAsk" | "ChatSay", id: string | undefined): string | undefined =>
  id === undefined ? undefined : `${action}:${id}`;

export const chatSay = (deps: Deps, caller: Caller, body: ParsedRequest<"ChatSay">): Promise<Reply> =>
  talkAction(
    deps,
    caller,
    body,
    {
      ...seatOf(body),
      channel: body.channel,
      kind: "chat-say",
      text: body.text,
      ...(body.to === undefined ? {} : { to: body.to })
    },
    requestOf("ChatSay", body.requestId)
  );

export const chatAsk = (deps: Deps, caller: Caller, body: ParsedRequest<"ChatAsk">): Promise<Reply> =>
  talkAction(
    deps,
    caller,
    body,
    {
      ...seatOf(body),
      channel: body.channel,
      intent: body.intent,
      kind: "chat-ask",
      ...(body.subject === undefined ? {} : { subject: body.subject }),
      ...(body.to === undefined ? {} : { to: body.to })
    },
    requestOf("ChatAsk", body.requestId)
  );

export const chatOpenGroup = (deps: Deps, caller: Caller, body: ParsedRequest<"ChatOpenGroup">): Promise<Reply> =>
  talkAction(deps, caller, body, { ...seatOf(body), kind: "chat-open-group", members: body.members });

export const chatMute = (deps: Deps, caller: Caller, body: ParsedRequest<"ChatMute">): Promise<Reply> =>
  talkAction(deps, caller, body, {
    ...seatOf(body),
    kind: "chat-mute",
    target: body.target,
    ...(body.undo === true ? { undo: true } : {})
  });

export const chatReport = (deps: Deps, caller: Caller, body: ParsedRequest<"ChatReport">): Promise<Reply> =>
  talkAction(deps, caller, body, {
    ...seatOf(body),
    channel: body.channel,
    id: body.id,
    kind: "chat-report",
    reason: body.reason
  });

/** The answer to a seat: its own talk as it now reads, the group an opening made or named, and the version. */
const answer =
  (factionId: FactionId, channel?: string) =>
  (record: GameRecord): Reply =>
    ok({ ...(channel === undefined ? {} : { channel }), chat: chatShape(record, factionId), version: record.version });

/** Runs one talk command (built from the body, parsed by the game's own `commandSchema`) and saves it with the seat's count of commands this turn. */
function talkAction(deps: Deps, caller: Caller, body: TalkRequest, command: unknown, request?: string): Promise<Reply> {
  return mutate(deps, caller, body, async (found): Promise<Decision> => {
    const { record } = found;
    const { factionId } = body;
    // A repeat of a say or an ask that landed (the same request id, seat and turn) is that message, not another, even if the deadline has since passed.
    const known = actsOf(record).requests?.[factionId] ?? [];
    if (
      found.seats.includes(factionId) &&
      request !== undefined &&
      record.state.turnNumber === body.turnNumber &&
      known.includes(request)
    )
      return answer(factionId)(record);
    const parsed = parseCommand(command);
    // A lobby has only the table to talk at: a say to it, as one of the caller's sides, and nothing else.
    if (record.phase === "lobby") {
      if (!parsed.ok) return refuse("malformed");
      const said = parsed.command;
      if (said.kind !== "chat-say" || said.channel !== tableId) return refuse("not-started");
      return await decide(deps, found, said, request, () =>
        sayInLobby(found.scenario, record, found.actor, { factionId, text: said.text })
      );
    }
    const stopped = notPlaying(record);
    if (stopped !== undefined) return refuse(stopped.code);
    const late = await lateFor(deps, record);
    if (late !== undefined) return late;
    if (!parsed.ok || !isTalk(parsed.command)) return refuse("malformed");
    const talk = parsed.command;
    return await decide(deps, found, talk, request, () =>
      applyCommand(found.scenario, record, found.actor.playerId, talk, deps.now(), unusedEntropy)
    );
  });
}

async function decide(
  deps: Deps,
  found: Found,
  command: TalkCommand,
  request: string | undefined,
  run: () => ReturnType<typeof sayInLobby>
): Promise<Decision> {
  const { record } = found;
  const { factionId } = command;
  const result = run();
  if (!result.ok) return refusedTalk(found, command, result.refusal);
  // A repeat of something already done changes nothing: a mute given again, one taken back that was not there.
  if (sameChat(result.record.state.chat, record.state.chat)) return answer(factionId)(record);
  const acts = actsOf(record);
  // A lobby's turn never moves, so its says are not counted (the text limit and the route throttle still apply).
  if (record.phase !== "lobby" && (acts.by[factionId] ?? 0) >= maxChatCommands) return refuse("chat-limit");
  const requests =
    request === undefined
      ? acts.requests
      : { ...acts.requests, [factionId]: [...(acts.requests?.[factionId] ?? []), request].slice(-keptRequests) };
  // The first report makes the game's secret for the host's opaque handles (drawn from the injected random bytes, kept with the record, never in a view).
  const key = command.kind === "chat-report" && record.chatKey === undefined ? await newKey(deps) : record.chatKey;
  const next: GameRecord = {
    ...result.record,
    ...(key === undefined ? {} : { chatKey: key }),
    chatActs: {
      by: { ...acts.by, [factionId]: (acts.by[factionId] ?? 0) + 1 },
      ...(requests === undefined ? {} : { requests }),
      turn: record.state.turnNumber
    }
  };
  const opened = command.kind === "chat-open-group" ? groupOf(next, factionId, command.members) : undefined;
  const hostSeats = seatsOf(found.scenario, next, found.meta.hostId);
  return { push: pushOf(record, next, found.meta.hostId, hostSeats), record: next, reply: answer(factionId, opened) };
}

/** A report made again and a group opened again are done: the answer is how things stand (a group's id is its members' own, in the caller's view). */
function refusedTalk(
  found: Found,
  command: TalkCommand,
  why: GameRefusal | { readonly code: OnlineRefusalCode }
): Reply {
  const { record } = found;
  if (!("refusal" in why)) return refusal(why);
  if (why.code === "bad-chat" && why.refusal.code === "already-reported") return answer(command.factionId)(record);
  if (why.code === "bad-chat" && why.refusal.code === "group-exists" && command.kind === "chat-open-group")
    return answer(command.factionId, groupOf(record, command.factionId, command.members))(record);
  return refusal(why);
}

/**
 * The host takes a report off its list once read, by the handle it was given. Only the host: `not-host` for anyone else, a seat holder
 * included. A handle that matches no waiting report (forged, or already cleared) is refused as `message-unknown`. The answer is the
 * reports still waiting, as the host reads them.
 */
export function chatClearReport(deps: Deps, caller: Caller, body: ParsedRequest<"ChatClearReport">): Promise<Reply> {
  return mutate(deps, caller, body, (found): Decision => {
    if (!found.actor.host) return refuse("not-host");
    const { record } = found;
    const stopped = notPlaying(record);
    if (stopped !== undefined) return refuse(stopped.code);
    const hostSeats = seatsOf(found.scenario, record, found.meta.hostId);
    const { chatKey } = record;
    const target =
      chatKey === undefined
        ? undefined
        : (record.state.chat?.reports ?? []).find((report) => reportHandle(chatKey, report) === body.handle);
    if (target === undefined) return refuse("bad-chat", { code: "message-unknown" });
    const clear = {
      by: target.by,
      channel: target.channel,
      id: target.id,
      kind: "chat-clear-report",
      turnNumber: record.state.turnNumber
    } as const;
    const result = applyCommand(found.scenario, record, found.actor.playerId, clear, deps.now(), unusedEntropy);
    if (!result.ok) return refusal(result.refusal);
    const reply = (saved: GameRecord): Reply => ok({ reports: hostReports(saved, hostSeats), version: saved.version });
    return { push: pushOf(record, result.record, found.meta.hostId, hostSeats), record: result.record, reply };
  });
}
