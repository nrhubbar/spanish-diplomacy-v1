import type { ChatChannel, ChatState, FactionId, GameState } from "../types";

/** The chat part of a state, empty when it has none. */
export const emptyChat: ChatState = { channels: [], mutes: [], reports: [] };

export const chatOf = (state: Pick<GameState, "chat">): ChatState => state.chat ?? emptyChat;

const optional = ["acts", "lies", "log", "tone"] as const;

/** The state with its chat replaced; an empty one is not kept, so a game nobody talks in stays as it was. */
export function withChat<State extends Pick<GameState, "chat">>(state: State, chat: ChatState): State {
  const rest = Object.fromEntries(Object.entries(state).filter(([name]) => name !== "chat"));
  const empty =
    chat.channels.length === 0 &&
    chat.mutes.length === 0 &&
    chat.reports.length === 0 &&
    optional.every((name) => {
      const value = chat[name];
      return value === undefined || (Array.isArray(value) && value.length === 0);
    });
  return (empty ? rest : { ...rest, chat }) as State;
}

/** The table every side sees. */
export const tableId = "table";

/** The channel for a pair: ids in scenario order, so there is one name for it whoever asks. */
export function pairId(factions: readonly FactionId[], a: FactionId, b: FactionId): string {
  const [first, second] = factions.indexOf(a) <= factions.indexOf(b) ? [a, b] : [b, a];
  return `pair:${first}:${second}`;
}

/**
 * The channel an id names, or undefined when it names none: the table, a group that exists, or a
 * pair of two different sides of the scenario written in scenario order. A pair or the table that
 * has no message yet is a channel that is simply empty.
 */
export function channelNamed(chat: ChatState, factions: readonly FactionId[], id: string): ChatChannel | undefined {
  const found = chat.channels.find((channel) => channel.id === id);
  if (found !== undefined) return found;
  if (id === tableId) return { id, kind: "table", members: [], messages: [], next: 1 };
  const parts = id.split(":");
  const [kind, a, b] = parts;
  if (kind !== "pair" || parts.length !== 3 || a === undefined || b === undefined) return undefined;
  const [x, y] = [factions.indexOf(a as FactionId), factions.indexOf(b as FactionId)];
  if (x < 0 || y < 0 || x >= y) return undefined;
  return { id, kind: "pair", members: [a as FactionId, b as FactionId], messages: [], next: 1 };
}

/** Whether a side is in a channel: everyone is at the table. */
export const inChannel = (channel: ChatChannel, side: FactionId): boolean =>
  channel.kind === "table" || channel.members.includes(side);

/** Replaces a channel (or adds it) in a chat state, keeping the order channels were made in. */
export function withChannel(chat: ChatState, channel: ChatChannel): ChatState {
  const known = chat.channels.some((candidate) => candidate.id === channel.id);
  return {
    ...chat,
    channels: known
      ? chat.channels.map((candidate) => (candidate.id === channel.id ? channel : candidate))
      : [...chat.channels, channel]
  };
}
