import type { ChatState, FactionId } from "../../main/engine/types";
import { seatsOf } from "../../main/game/projection";
import { parseCommand } from "../../main/game/commandSchema";
import { applyCommand } from "../../main/game/service";
import type { ChatCommandActs, GameRecord, GameRefusal, PlayerId } from "../../main/game/types";
import type { ChangeKind } from "../socket/types";
import { afterDeadline, malformed, mutate, notPlaying, ok, refuse, unusedEntropy, type Decision } from "./actions";
import { parseBody } from "./schemas";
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

type ChatAction = "ChatAsk" | "ChatClearReport" | "ChatMute" | "ChatOpenGroup" | "ChatReport" | "ChatSay";

/** `bad-chat` carries the engine's reason in `refusal`; every other code is the service's own. */
function refusal(why: GameRefusal): Reply {
  return why.code === "bad-chat" ? refuse("bad-chat", why.refusal) : refuse(why.code);
}

const actsOf = (record: GameRecord): ChatCommandActs => (record.chatActs?.turn === record.state.turnNumber ? record.chatActs : { by: {}, turn: record.state.turnNumber });

/** The same JSON whatever order its keys came in. */
const canonical = (value: unknown): string => JSON.stringify(value, (_key, item: unknown) => (typeof item === "object" && item !== null && !Array.isArray(item) ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => a.localeCompare(b))) : item));
const sameChat = (a: ChatState | undefined, b: ChatState | undefined): boolean => canonical(a) === canonical(b);

/**
 * Who is told: exactly the players whose own view of the talk changed (the view they would be sent, compared before and after: the
 * members of a channel for a message, an answer or a group; the muter; the reporter; whoever the table is) and the host when the
 * reports it can read changed (in full for what its own seat may read, else an opaque handle and the turn). A seat that is not a member of a channel sees no change, so it is told nothing and learns nothing by timing.
 */
function pushOf(before: GameRecord, after: GameRecord, host: PlayerId, hostSeats: readonly FactionId[]): { readonly kind: ChangeKind; readonly to: readonly PlayerId[] } {
  const seen = (record: GameRecord, id: FactionId): string => JSON.stringify(chatShape(record, id));
  const changed = (Object.keys(after.seats) as FactionId[]).filter((id) => seen(before, id) !== seen(after, id));
  const reports = JSON.stringify(hostReports(before, hostSeats)) !== JSON.stringify(hostReports(after, hostSeats));
  return { kind: "chat", to: [...new Set([...holders(after, changed), ...(reports ? [host] : [])])] };
}

/** A group among the seat's own channels with exactly these members (the engine says `group-exists` only for a group the sender is in). */
function groupOf(record: GameRecord, factionId: FactionId, members: readonly string[]): string | undefined {
  const wanted = [...new Set(members)].sort();
  return chatShape(record, factionId).channels.find((channel) => channel.kind === "group" && canonical([...channel.members].sort()) === canonical(wanted))?.id;
}

/** The game's secret for report handles: 32 fresh bytes (the same guard as the one a new game draws under). */
async function newKey(deps: Deps): Promise<string> {
  const bytes = await deps.entropy();
  if (bytes.length < 64) throw new Error("The entropy source returned fewer than 64 bytes.");
  return Buffer.from(bytes.slice(0, 32)).toString("hex");
}

export async function chatAction(action: Exclude<ChatAction, "ChatClearReport">, deps: Deps, caller: Caller, input: unknown): Promise<Reply> {
  const body = parseBody(action, input);
  if (body === undefined) return malformed();
  const factionId = body.factionId as FactionId;
  const given = action === "ChatSay" || action === "ChatAsk" ? (body as { readonly requestId?: string }).requestId : undefined;
  // (Request ids are kept as `<Action>:<id>`; nothing had shipped when this format was chosen, so no older records need reading.)
  // Kept per kind of command, so an ask is never taken for a say that used the same id.
  const request = given === undefined ? undefined : `${action}:${given}`;
  const seat = { factionId: body.factionId, turnNumber: body.turnNumber };
  const command = ((): unknown => {
    switch (action) {
      case "ChatSay": { const say = body as { channel: string; text: string; to?: string }; return { ...seat, channel: say.channel, kind: "chat-say", text: say.text, ...(say.to === undefined ? {} : { to: say.to }) }; }
      case "ChatAsk": { const ask = body as { channel: string; intent: string; subject?: string; to?: string }; return { ...seat, channel: ask.channel, intent: ask.intent, kind: "chat-ask", ...(ask.subject === undefined ? {} : { subject: ask.subject }), ...(ask.to === undefined ? {} : { to: ask.to }) }; }
      case "ChatOpenGroup": return { ...seat, kind: "chat-open-group", members: (body as { members: string[] }).members };
      case "ChatMute": { const mute = body as { target: string; undo?: true }; return { ...seat, kind: "chat-mute", target: mute.target, ...(mute.undo === true ? { undo: true } : {}) }; }
      case "ChatReport": { const report = body as { channel: string; id: string; reason: string }; return { ...seat, channel: report.channel, id: report.id, kind: "chat-report", reason: report.reason }; }
    }
  })();
  /** The answer to a seat: its own talk as it now reads, the group an opening made or named, and the version. */
  const answer = (channel?: string) => (record: GameRecord): Reply => ok({ ...(channel === undefined ? {} : { channel }), chat: chatShape(record, factionId), version: record.version });
  return mutate(deps, caller, body, async (found): Promise<Decision> => {
    const { record } = found;
    const acts = actsOf(record);
    // A repeat of a say or an ask that landed (the same request id, the same seat, the same turn) is that message, not another, even if the deadline has since passed.
    if (found.seats.includes(factionId) && request !== undefined && record.state.turnNumber === body.turnNumber && (acts.requests?.[factionId] ?? []).includes(request)) return answer()(record);
    const stopped = notPlaying(record);
    if (stopped !== undefined) return stopped;
    const late = await afterDeadline(deps, record);
    if (late !== undefined) return late;
    const parsed = parseCommand(command);
    if (!parsed.ok) return malformed();
    const result = applyCommand(found.scenario, record, found.caller, parsed.command, deps.now(), unusedEntropy);
    if (!result.ok) {
      const why = result.refusal;
      // A report made again and a group opened again are done: the answer is how things stand (a group's id is its members' own, in the caller's view).
      if (why.code === "bad-chat" && why.refusal.code === "already-reported") return answer()(record);
      if (why.code === "bad-chat" && why.refusal.code === "group-exists") {
        return answer(groupOf(record, factionId, (parsed.command as unknown as { members: string[] }).members))(record);
      }
      return refusal(why);
    }
    // A repeat of something already done changes nothing: a mute given again, one taken back that was not there.
    if (sameChat(result.record.state.chat, record.state.chat)) return answer()(record);
    if ((acts.by[factionId] ?? 0) >= maxChatCommands) return refuse("chat-limit");
    const requests = request === undefined ? acts.requests : { ...acts.requests, [factionId]: [...(acts.requests?.[factionId] ?? []), request].slice(-keptRequests) };
    // The first report makes the game's secret for the host's opaque handles (drawn from the injected random bytes, kept with the record, never in a view).
    const key = action === "ChatReport" && record.chatKey === undefined ? await newKey(deps) : record.chatKey;
    const next: GameRecord = { ...result.record, ...(key === undefined ? {} : { chatKey: key }), chatActs: { by: { ...acts.by, [factionId]: (acts.by[factionId] ?? 0) + 1 }, ...(requests === undefined ? {} : { requests }), turn: record.state.turnNumber } };
    const opened = parsed.command.kind === "chat-open-group" ? groupOf(next, factionId, parsed.command.members) : undefined;
    return { push: pushOf(record, next, found.meta.hostId, seatsOf(found.scenario, next, found.meta.hostId)), record: next, reply: answer(opened) };
  });
}

/**
 * The host takes a report off its list once read, by the handle it was given. Only the host: `not-host` for anyone else, a seat holder
 * included. A handle that matches no waiting report (forged, or already cleared) is refused as `message-unknown`. The answer is the
 * reports still waiting, as the host reads them.
 */
export async function chatClearReport(deps: Deps, caller: Caller, input: unknown): Promise<Reply> {
  const body = parseBody("ChatClearReport", input);
  if (body === undefined) return malformed();
  return mutate(deps, caller, body, (found): Decision => {
    if (!found.host) return refuse("not-host");
    const { record } = found;
    const stopped = notPlaying(record);
    if (stopped !== undefined) return stopped;
    const hostSeats = seatsOf(found.scenario, record, found.meta.hostId);
    const target = record.chatKey === undefined ? undefined : (record.state.chat?.reports ?? []).find((report) => reportHandle(record.chatKey as string, report) === body.handle);
    if (target === undefined) return refuse("bad-chat", { code: "message-unknown" });
    const result = applyCommand(found.scenario, record, found.caller, { by: target.by, channel: target.channel, id: target.id, kind: "chat-clear-report", turnNumber: record.state.turnNumber }, deps.now(), unusedEntropy);
    if (!result.ok) return refusal(result.refusal);
    const reply = (saved: GameRecord): Reply => ok({ reports: hostReports(saved, hostSeats), version: saved.version });
    return { push: pushOf(record, result.record, found.meta.hostId, hostSeats), record: result.record, reply };
  });
}

export const chatSay = (deps: Deps, caller: Caller, input: unknown): Promise<Reply> => chatAction("ChatSay", deps, caller, input);
export const chatAsk = (deps: Deps, caller: Caller, input: unknown): Promise<Reply> => chatAction("ChatAsk", deps, caller, input);
export const chatOpenGroup = (deps: Deps, caller: Caller, input: unknown): Promise<Reply> => chatAction("ChatOpenGroup", deps, caller, input);
export const chatMute = (deps: Deps, caller: Caller, input: unknown): Promise<Reply> => chatAction("ChatMute", deps, caller, input);
export const chatReport = (deps: Deps, caller: Caller, input: unknown): Promise<Reply> => chatAction("ChatReport", deps, caller, input);
