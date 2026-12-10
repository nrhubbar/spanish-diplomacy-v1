import { chatOf, channelNamed, pairId, tableId } from "../../../engine/chat/state";
import type {
  ChatBand,
  ChatChannel,
  ChatMessage,
  FactionId,
  GameState,
  Scenario,
  TurnOutcome,
  VoicesRules
} from "../../../engine/types";

/**
 * What the talk screens read, worked out from the game as the viewer sees it (`viewFor` has already
 * left out every channel the seat is not in, and the messages of anyone it has muted). Pure, and
 * free of words: the sentences come from `presentation/diplomacy/chat`, loaded when a channel opens.
 */

/** Whether the game has talk at all: a `voices` block, and the diplomacy block the tab lives in. */
export const hasTalk = (scenario: Scenario): boolean =>
  scenario.voices !== undefined && scenario.diplomacy !== undefined;

/** The scenario's talk rules. The screens are only drawn for a scenario that has them. */
export function voicesOf(scenario: Scenario): VoicesRules {
  if (scenario.voices === undefined) throw new Error("This scenario has no talk.");
  return scenario.voices;
}

const factionIds = (scenario: Scenario): readonly FactionId[] => scenario.factions.map((faction) => faction.id);

/** The channel an id names as this seat reads it; one with nothing said yet is simply empty. */
export const channelFor = (scenario: Scenario, state: GameState, id: string): ChatChannel | undefined =>
  channelNamed(chatOf(state), factionIds(scenario), id);

/** The pair channel between the viewer and a side. */
export const pairWith = (scenario: Scenario, viewer: FactionId, other: FactionId): string =>
  pairId(factionIds(scenario), viewer, other);

export const tableChannel = tableId;

/** The groups the viewer is in, in the order they were made. */
export const groupsOf = (state: GameState): readonly ChatChannel[] =>
  chatOf(state).channels.filter((channel) => channel.kind === "group");

/** The number a message's id stands for (ids are numbers within a channel). */
export const numberOf = (message: Pick<ChatMessage, "id">): number => Number(message.id);

/** The highest message id in a channel, 0 when nothing was said. */
export const latestIn = (channel: ChatChannel | undefined): number =>
  channel?.messages.reduce((top, message) => Math.max(top, numberOf(message)), 0) ?? 0;

/** How many messages from others the viewer has not yet seen in a channel: those newer than what was read. */
export const unreadIn = (channel: ChatChannel | undefined, viewer: FactionId, seen: number): number =>
  channel?.messages.filter((message) => message.author !== viewer && numberOf(message) > seen).length ?? 0;

/** How far a computer trusts the viewer, in the engine's four bands. */
export function bandOf(rules: VoicesRules, trust: number): ChatBand {
  return trust < rules.bands.hostile
    ? "hostile"
    : trust < rules.bands.wary
      ? "wary"
      : trust < rules.bands.neutral
        ? "neutral"
        : "warm";
}

/** The other side of a pair channel. */
export const otherIn = (channel: ChatChannel, viewer: FactionId): FactionId | undefined =>
  channel.members.find((member) => member !== viewer);

/** The sides a channel names besides the viewer, in the scenario's order. */
export const othersIn = (scenario: Scenario, channel: ChatChannel, viewer: FactionId): readonly FactionId[] =>
  factionIds(scenario).filter((id) => id !== viewer && channel.members.includes(id));

type Broken = Extract<TurnOutcome, { readonly kind: "statement-broken" }>;

/**
 * The conversation a statement that did not hold was heard in, for the viewer: the table, the pair of
 * the speaker and the one it told, or the viewer's group that has exactly the sides that heard it.
 * The outcome names the kind of channel and who heard it, never an id.
 */
export function statementChannel(scenario: Scenario, state: GameState, outcome: Broken): string | undefined {
  if (outcome.channel === "table") return tableId;
  if (outcome.channel === "pair") return pairId(factionIds(scenario), outcome.speaker, outcome.to);
  const heard = new Set(outcome.audience);
  return groupsOf(state).find(
    (group) => group.members.length === heard.size && group.members.every((member) => heard.has(member))
  )?.id;
}
