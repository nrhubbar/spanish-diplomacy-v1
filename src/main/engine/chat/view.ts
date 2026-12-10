import type { AskBody, ChatChannel, ChatMessage, ChatState, FactionId, ReplyBody } from "../types";
import { inChannel } from "./state";

/**
 * What a seat may read of the chat (private by default; `viewFor` calls this and nothing else
 * leaves the record):
 * - the table, the pair channels the seat is in, and the group channels it belongs to; no trace of
 *   any other channel, not even that one exists, and no count of its messages;
 * - a message's id is a number within its channel, so ids say nothing of talk elsewhere;
 * - the messages of an author the seat has muted are left out of the seat's own copy, and of no one else's;
 * - the seat's own mutes and reports, and no one else's;
 * - never the log of stated intentions, the lies counted, the tone points, the turn's counts or
 *   the total posted: those are the computers' and the host's.
 * With no viewer (a shared screen) only the table is left.
 */
export function chatView(chat: ChatState | undefined, viewer: FactionId | undefined): ChatState | undefined {
  if (chat === undefined) return undefined;
  const muted = new Set(chat.mutes.filter((entry) => entry.by === viewer).map((entry) => entry.author));
  const channels = chat.channels
    .filter((channel) => (viewer === undefined ? channel.kind === "table" : inChannel(channel, viewer)))
    .map((channel): ChatChannel => ({
      id: channel.id,
      kind: channel.kind,
      members: [...channel.members],
      messages: channel.messages.filter((message) => !muted.has(message.author)).map(messageView),
      next: channel.next
    }));
  const mutes =
    viewer === undefined ? [] : chat.mutes.filter((entry) => entry.by === viewer).map((entry) => ({ ...entry }));
  const reports =
    viewer === undefined ? [] : chat.reports.filter((entry) => entry.by === viewer).map((entry) => ({ ...entry }));
  if (channels.length === 0 && mutes.length === 0 && reports.length === 0) return undefined;
  return { channels, mutes, reports };
}

/** Rebuilt field by field: a field added to a message is private until it is named here. */
function messageView(message: ChatMessage): ChatMessage {
  const { body } = message;
  return {
    author: message.author,
    body: typeof body === "string" ? body : "to" in body && "variant" in body ? replyView(body) : askView(body),
    id: message.id,
    kind: message.kind,
    turn: message.turn
  };
}

function askView(body: AskBody): AskBody {
  return {
    intent: body.intent,
    ...(body.subject === undefined ? {} : { subject: body.subject }),
    ...(body.to === undefined ? {} : { to: body.to })
  };
}

function replyView(body: ReplyBody): ReplyBody {
  return {
    band: body.band,
    claim: body.claim,
    intent: body.intent,
    ...(body.number === undefined ? {} : { number: body.number }),
    ...(body.place === undefined ? {} : { place: body.place }),
    ...(body.side === undefined ? {} : { side: body.side }),
    to: body.to,
    ...(body.turn === undefined ? {} : { turn: body.turn }),
    variant: body.variant
  };
}

/** The reports a host reads: every report, in order, and nothing of any message but where to find it. */
export const reportsForHost = (chat: ChatState | undefined): ChatState["reports"] => chat?.reports ?? [];
