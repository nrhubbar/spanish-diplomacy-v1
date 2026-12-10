import { omit } from "../objects";
import { sha256 } from "../sha256";
import type {
  AskBody,
  ChatActs,
  ChatChannel,
  ChatMessage,
  ChatReport,
  ChatRefusal,
  ChatState,
  FactionId,
  ReplyBody,
  ReportReason,
  StatedIntention,
  VoicesRules
} from "../types";
import { channelNamed, inChannel, withChannel } from "./state";

/**
 * The rules of talk that need only the chat state: who may post where, how much, what is kept and
 * what is dropped. Pure. Nothing here reads a board, so talk can never change one. Every refusal
 * is a code; a refused command changes nothing.
 */

export type Posted =
  | { readonly channel: string; readonly chat: ChatState; readonly id: string; readonly ok: true }
  | { readonly ok: false; readonly refusal: ChatRefusal };
export type Changed =
  { readonly chat: ChatState; readonly ok: true } | { readonly ok: false; readonly refusal: ChatRefusal };

const refuse = (code: ChatRefusal["code"]): { readonly ok: false; readonly refusal: ChatRefusal } => ({
  ok: false,
  refusal: { code }
});

/** How many of its own messages each author keeps in a channel of a kind. Nothing one author says takes another's place. */
const keepOf = (rules: VoicesRules, kind: ChatChannel["kind"]): number =>
  kind === "table" ? rules.limits.ringTable : kind === "pair" ? rules.limits.ringPair : rules.limits.ringGroup;

/** The openings still inside the window. */
const liveOpens = (chat: ChatState, rules: VoicesRules, turn: number): NonNullable<ChatState["opens"]> =>
  (chat.opens ?? []).filter((entry) => turn - entry.turn < rules.limits.windowTurns);

/** How many pairs and groups (or only groups) a seat has opened inside the window: its own doing alone. */
const openedBy = (chat: ChatState, rules: VoicesRules, by: FactionId, turn: number, groupsOnly: boolean): number =>
  liveOpens(chat, rules, turn).filter((entry) => entry.by === by && (!groupsOnly || entry.group)).length;

/** This turn's counts: a new turn starts them again. */
function actsFor(chat: ChatState, turn: number): ChatActs {
  return chat.acts?.turn === turn ? chat.acts : { channels: {}, groups: {}, reports: {}, said: {}, turn };
}

const bump = (counts: Readonly<Record<string, number>>, key: string): Readonly<Record<string, number>> => ({
  ...counts,
  [key]: (counts[key] ?? 0) + 1
});

const isReported = (chat: ChatState, channel: string, id: string): boolean =>
  chat.reports.some((report) => report.channel === channel && report.id === id);

/**
 * Retention is by AUTHOR, in every channel: each author's last `ring` messages stay (a reported one stays too), and a computer's
 * answer is kept with the question it answered and goes with it. So no one's words push another's off, and no coalition of
 * fewer than all the seats can remove a message of another seat: the whole is bounded by the seats and not by what is said.
 */
function trimmed(chat: ChatState, rules: VoicesRules): ChatState {
  const channels = chat.channels.map((channel): ChatChannel => {
    const dropped = new Set<ChatMessage>();
    const mine = new Map<FactionId, ChatMessage[]>();
    for (const message of channel.messages)
      if (message.kind !== "reply") mine.set(message.author, [...(mine.get(message.author) ?? []), message]);
    for (const own of mine.values())
      for (const message of own.slice(0, Math.max(0, own.length - keepOf(rules, channel.kind))))
        if (!isReported(chat, channel.id, message.id)) dropped.add(message);
    // Typed to admit undefined: the infra typecheck, without exactOptionalPropertyTypes, reads an optional `to` as possibly undefined.
    const asked = new Set<string | undefined>(
      channel.messages
        .filter((message) => message.kind !== "reply" && !dropped.has(message))
        .map((message) => message.id)
    );
    const messages = channel.messages.filter(
      (message) =>
        !dropped.has(message) &&
        (message.kind !== "reply" ||
          isReported(chat, channel.id, message.id) ||
          (typeof message.body !== "string" && "to" in message.body && asked.has(message.body.to)))
    );
    return messages.length === channel.messages.length ? channel : { ...channel, messages };
  });
  return { ...chat, channels };
}

function append(
  chat: ChatState,
  rules: VoicesRules,
  channel: ChatChannel,
  message: Omit<ChatMessage, "id">
): { readonly chat: ChatState; readonly id: string } {
  const id = String(channel.next);
  const made: ChatMessage = { ...message, id };
  const next = withChannel(chat, { ...channel, messages: [...channel.messages, made], next: channel.next + 1 });
  return { chat: trimmed(next, rules), id };
}

/**
 * A person's message: free text, or a question from the fixed list. The sender must be in the
 * channel, may not exceed the seat's messages for the turn or the channel's, and a text must be
 * non-empty and within the cap. Computers' answers go through `reply`, which has no such caps.
 */
export function post(
  chat: ChatState,
  rules: VoicesRules,
  factions: readonly FactionId[],
  by: FactionId,
  channelId: string,
  body: AskBody | string,
  turn: number
): Posted {
  const channel = channelNamed(chat, factions, channelId);
  if (channel === undefined) return refuse("bad-channel");
  // A group that is not the sender's reads as no group at all: nothing tells whether it exists.
  if (!inChannel(channel, by)) return refuse(channel.kind === "group" ? "bad-channel" : "not-a-member");
  // Only a seat's own OPENINGS count against it, over a window of turns: what others say, and how long they keep a channel going, costs it nothing.
  const fresh = channel.kind === "pair" && !chat.channels.some((known) => known.id === channel.id);
  if (fresh && openedBy(chat, rules, by, turn, false) >= rules.limits.openPerWindow) return refuse("too-many-channels");
  if (typeof body === "string") {
    if (body.trim().length === 0) return refuse("empty-text");
    if (body.length > rules.limits.textMax) return refuse("too-long");
  }
  const acts = actsFor(chat, turn);
  if ((acts.said[by] ?? 0) >= rules.limits.saidPerTurn) return refuse("too-many-messages");
  // A seat's share of a channel's turn: the cap is on each seat, so it can never be used up by fewer than all of them.
  if ((acts.channels[`${channel.id}|${by}`] ?? 0) >= rules.limits.channelPerSeat) return refuse("channel-busy");
  if (channel.kind === "table" && (acts.tabled?.[by] ?? 0) >= rules.limits.tablePerTurn)
    return refuse("too-many-messages");
  const counted: ChatState = {
    ...chat,
    ...(fresh ? { opens: [...liveOpens(chat, rules, turn), { by, group: false, turn }] } : {}),
    acts: {
      ...acts,
      channels: bump(acts.channels, `${channel.id}|${by}`),
      said: bump(acts.said, by),
      ...(channel.kind === "table" ? { tabled: bump(acts.tabled ?? {}, by) } : {})
    }
  };
  const made = append(counted, rules, fresh ? { ...channel, opened: turn, opener: by } : channel, {
    author: by,
    body: typeof body === "string" ? body.trim() : body,
    kind: typeof body === "string" ? "say" : "ask",
    turn
  });
  return { channel: channel.id, chat: made.chat, id: made.id, ok: true };
}

/** A computer's answer, as codes, in a channel it is in. No caps: each answers a message that was itself capped. */
export function reply(
  chat: ChatState,
  rules: VoicesRules,
  factions: readonly FactionId[],
  author: FactionId,
  channelId: string,
  body: ReplyBody,
  turn: number
): Posted {
  const channel = channelNamed(chat, factions, channelId);
  if (channel === undefined) return refuse("bad-channel");
  if (!inChannel(channel, author)) return refuse("not-a-member");
  const made = append(chat, rules, channel, { author, body, kind: "reply", turn });
  return { channel: channel.id, chat: made.chat, id: made.id, ok: true };
}

/**
 * Opens a group channel: the opener and at least `groupMin - 1` others, at most `groupMax`, the
 * members fixed from now. Its id is a hash of who opened it, who is in it and the turn, so it counts
 * nothing; the limit is on the opener's own groups.
 */
export function openGroup(
  chat: ChatState,
  rules: VoicesRules,
  factions: readonly FactionId[],
  by: FactionId,
  members: readonly FactionId[],
  turn: number
): Posted {
  const unique = factions.filter((id) => members.includes(id));
  if (unique.length !== new Set(members).size) return refuse("unknown-side");
  if (!unique.includes(by)) return refuse("bad-group");
  if (unique.length < rules.limits.groupMin || unique.length > rules.limits.groupMax) return refuse("bad-group");
  const groups = chat.channels.filter((channel) => channel.kind === "group");
  // An identical group has the opener in it, so the refusal tells nothing it did not know.
  if (
    groups.some(
      (group) => group.members.length === unique.length && group.members.every((id, place) => id === unique[place])
    )
  )
    return refuse("group-exists");
  if (
    openedBy(chat, rules, by, turn, true) >= rules.limits.groupsPerWindow ||
    openedBy(chat, rules, by, turn, false) >= rules.limits.openPerWindow
  )
    return refuse("too-many-groups");
  const acts = actsFor(chat, turn);
  if ((acts.groups[by] ?? 0) >= rules.limits.groupsPerTurn) return refuse("too-many-groups");
  const id = `group:${sha256(`${by}|${unique.join(",")}|${String(turn)}`).slice(0, 10)}`;
  const next: ChatState = {
    ...withChannel(chat, { id, kind: "group", members: unique, messages: [], next: 1, opened: turn, opener: by }),
    acts: { ...acts, groups: bump(acts.groups, by) },
    opens: [...liveOpens(chat, rules, turn), { by, group: true, turn }]
  };
  return { channel: id, chat: next, id: "", ok: true };
}

/** Hides a person's messages from the muter's own screen, or shows them again. Nothing else changes. */
export function mute(chat: ChatState, rules: VoicesRules, by: FactionId, author: FactionId, undo: boolean): Changed {
  if (by === author) return refuse("not-a-person");
  const has = chat.mutes.some((entry) => entry.by === by && entry.author === author);
  if (undo)
    return {
      chat: { ...chat, mutes: chat.mutes.filter((entry) => !(entry.by === by && entry.author === author)) },
      ok: true
    };
  if (has) return { chat, ok: true };
  if (chat.mutes.filter((entry) => entry.by === by).length >= rules.limits.maxMutes) return refuse("too-many-mutes");
  return { chat: { ...chat, mutes: [...chat.mutes, { author, by }] }, ok: true };
}

/** Records a report for the host: the message's id and channel, the reporter, the turn and a reason code, nothing of its text. */
export function report(
  chat: ChatState,
  rules: VoicesRules,
  factions: readonly FactionId[],
  by: FactionId,
  channelId: string,
  id: string,
  reason: ReportReason,
  turn: number
): Changed {
  const channel = channelNamed(chat, factions, channelId);
  if (channel === undefined || !inChannel(channel, by)) return refuse("message-unknown");
  const message = channel.messages.find((candidate) => candidate.id === id);
  if (message === undefined || message.author === by) return refuse("message-unknown");
  if (chat.reports.some((entry) => entry.by === by && entry.channel === channelId && entry.id === id))
    return refuse("already-reported");
  const acts = actsFor(chat, turn);
  if (
    (acts.reports[by] ?? 0) >= rules.limits.reportsPerTurn ||
    chat.reports.filter((entry) => entry.by === by).length >= rules.limits.reportsPerSeat
  )
    return refuse("too-many-reports");
  const made: ChatReport = { by, channel: channelId, id, reason, turn };
  return {
    chat: { ...chat, acts: { ...acts, reports: bump(acts.reports, by) }, reports: [...chat.reports, made] },
    ok: true
  };
}

/**
 * Whether a computer may log one more statement for an asker: an asker may fill `logPerSeat` of the
 * turn's log, and the log holds that many for every side in the game, so no coalition of fewer than
 * all the seats can fill it and silence the computers for everyone else.
 */
export function roomToState(chat: ChatState, rules: VoicesRules, asker: FactionId): boolean {
  const log = chat.log ?? [];
  return (
    log.length < Object.keys(rules.assign).length * rules.limits.logPerSeat &&
    log.filter((entry) => entry.to === asker).length < rules.limits.logPerSeat
  );
}

/** Logs what a computer stated and counts a lie. The log is never cut: a computer states nothing it could not later judge (`roomToState`). */
export function logStatement(chat: ChatState, entry: StatedIntention): ChatState {
  return {
    ...chat,
    log: [...(chat.log ?? []), entry],
    ...(entry.truth ? {} : { lies: { ...chat.lies, [entry.speaker]: (chat.lies?.[entry.speaker] ?? 0) + 1 } })
  };
}

/** The host takes a report off the list once it has read it, freeing the message to be trimmed and the seat to report again. */
export function clearReport(chat: ChatState, by: FactionId, channel: string, id: string): Changed {
  const kept = chat.reports.filter((entry) => !(entry.by === by && entry.channel === channel && entry.id === id));
  return kept.length === chat.reports.length
    ? refuse("message-unknown")
    : { chat: { ...chat, reports: kept }, ok: true };
}

/**
 * The chat after a turn's results: the statements that were judged are done with, so is the turn's
 * count, tone that has faded away is forgotten, and messages older than `keepTurns` go in every
 * channel alike (a reported one stays). A pair or table channel left empty is gone, and so is a
 * group nobody has spoken in for as long.
 */
export function settleChat(chat: ChatState | undefined, turn: number, rules?: VoicesRules): ChatState | undefined {
  if (chat === undefined) return undefined;
  const rest = (chat.log ?? []).filter((entry) => entry.turn > turn);
  const live = (chat.tone ?? []).filter(
    (entry) => rules === undefined || turn + 1 - entry.turn < rules.tone.fade.length
  );
  // A pair or a group lives while its OPENER speaks in it (others cannot keep it going past `keepTurns` of the opener's silence) and at most `channelTurns`
  // from its opening; a reported message stays until the host clears the report. The table has no opener and goes by its messages.
  const kept = (channel: ChatChannel): ChatChannel => {
    const limits = (rules as VoicesRules).limits;
    const aged = channel.messages.filter((message) => turn + 1 - message.turn <= limits.keepTurns);
    const alive =
      channel.kind === "table" ||
      channel.opener === undefined ||
      (turn + 1 - (channel.opened ?? turn + 1) < limits.channelTurns &&
        (aged.some((message) => message.author === channel.opener && message.kind !== "reply") ||
          (channel.kind === "group" && turn + 1 - (channel.opened ?? 0) <= limits.keepTurns)));
    return {
      ...channel,
      messages: (alive ? aged : [])
        .concat(
          channel.messages.filter(
            (message) => (!alive || !aged.includes(message)) && isReported(chat, channel.id, message.id)
          )
        )
        .sort((a, b) => Number(a.id) - Number(b.id))
    };
  };
  const channels =
    rules === undefined
      ? chat.channels
      : chat.channels
          .map(kept)
          .filter(
            (channel) =>
              channel.messages.length > 0 ||
              (channel.kind === "group" &&
                channel.opener !== undefined &&
                turn + 1 - (channel.opened ?? 0) <= rules.limits.keepTurns)
          );
  const opens = (chat.opens ?? []).filter(
    (entry) => rules === undefined || turn + 1 - entry.turn < rules.limits.windowTurns
  );
  const others = omit(chat, "log", "acts", "tone", "channels", "opens");
  return {
    ...others,
    channels,
    ...(opens.length === 0 ? {} : { opens }),
    ...(rest.length === 0 ? {} : { log: rest }),
    ...(live.length === 0 ? {} : { tone: live })
  };
}
