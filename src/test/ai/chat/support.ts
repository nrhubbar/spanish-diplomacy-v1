import { applyCommand, createGame, drawEntropy } from "../../../main/game/service";
import { playerView } from "../../../main/game/projection";
import type { ChatState, FactionId, GameState, Order, Scenario, VoicesRules } from "../../../main/engine/types";
import type { GameCommand, GameId, GameRecord, PlayerId, Seat } from "../../../main/game/types";
import { seededEntropy } from "../../../sim/entropy";
import { europeScenario, spainScenario } from "../diplomacy/support";
import { answerQuestion, type Given, type Question } from "../../../main/ai/chat/answer";
import { channelViewOf } from "../../../main/ai/chat/channelView";
import { planAnswer, type Own, type Plan } from "../../../main/ai/chat/plan";
import { treatyViewFor } from "../../../main/ai/diplomacy/facts";
import { legalMoves } from "../../../main/ai/orders/move";
import { initialGameState } from "../../../main/engine/resolution";
import type { AskBody, MoveOrder, StatedIntention } from "../../../main/engine/types";
import { withoutStart, withPact, withTrust } from "../diplomacy/support";

export { europeScenario, spainScenario };
export const f = (id: string): FactionId => id as FactionId;

export const players = ["ana", "ben", "cy"].map((id) => id as PlayerId);
export const [ana, ben, cy] = players as [PlayerId, PlayerId, PlayerId];

/** A new game of the scenario: `humans` are held by ana, ben and cy in order, every other seat is a computer. */
export function newGame(scenario: Scenario, humans: readonly string[], seed = 1): GameRecord {
  const seats = Object.fromEntries(
    scenario.factions.map((faction): [FactionId, Seat] => {
      const place = humans.indexOf(faction.id);
      return [faction.id, place < 0 ? { kind: "computer" } : { kind: "human", playerId: players[place] as PlayerId }];
    })
  ) as GameRecord["seats"];
  return createGame(
    scenario,
    { gameId: "g" as GameId, scenarioVersion: "v", seats, timerMinutes: 0 },
    0,
    seededEntropy(seed)()
  );
}

export const entropy = (seed = 2) => drawEntropy(seededEntropy(seed));

/** Applies a command for a player, returning the record or the refusal code (for a talk refusal, `bad-chat:<code>`). */
export function send(
  scenario: Scenario,
  record: GameRecord,
  player: PlayerId,
  command: { readonly [key: string]: unknown; readonly turnNumber?: number }
): GameRecord {
  const result = applyCommand(
    scenario,
    record,
    player,
    { ...command, turnNumber: command.turnNumber ?? record.state.turnNumber } as GameCommand,
    0,
    entropy()
  );
  if (!result.ok) throw new Error(`Refused: ${JSON.stringify(result.refusal)}`);
  return result.record;
}

export function refusal(
  scenario: Scenario,
  record: GameRecord,
  player: PlayerId,
  command: { readonly [key: string]: unknown; readonly turnNumber?: number }
): string {
  const result = applyCommand(
    scenario,
    record,
    player,
    { ...command, turnNumber: command.turnNumber ?? record.state.turnNumber } as GameCommand,
    0,
    entropy()
  );
  return result.ok
    ? "accepted"
    : result.refusal.code === "bad-chat"
      ? `bad-chat:${result.refusal.refusal.code}`
      : result.refusal.code;
}

export const chatOf = (record: GameRecord): ChatState => record.state.chat ?? { channels: [], mutes: [], reports: [] };
export const viewOf = (scenario: Scenario, record: GameRecord, player: PlayerId) =>
  playerView(scenario, record, player);

/** The record with a computer's saved orders replaced (they are fixed when the turn opens). */
export function withOrders(record: GameRecord, faction: FactionId, orders: readonly Order[]): GameRecord {
  const saved = record.orders[faction];
  if (saved === undefined) throw new Error("no orders");
  return { ...record, orders: { ...record.orders, [faction]: { ...saved, orders } } };
}

export const withState = (record: GameRecord, change: (state: GameState) => GameState): GameRecord => ({
  ...record,
  state: change(record.state)
});

// ---- Planning helpers (the answer engine, without the service) ----

export { withPact, withTrust };

/** The scenario's first turn without its starting wars and treaties: the chat tests were written on a board at peace. */
export const board = (scenario: Scenario): GameState => initialGameState(withoutStart(scenario));

/** A stream that gives these numbers in turn (then 0.5): first the refusal draw, then the choice, then the variant. */
export function draws(...values: readonly number[]): () => number {
  let at = 0;
  return () => values[at++] ?? 0.5;
}

/** Draws that make an answer the truth, whatever the persona. */
export const tell = (variant = 0.5): (() => number) => draws(0.99, 0, variant);
/** Draws that make a deceptive persona lie where a lie is possible, and hedge where only a hedge is. */
export const lie = (variant = 0.5): (() => number) => draws(0.99, 0.999, variant);
/** Draws that make a persona that cannot or will not lie hedge, where it is not wholly frank. */
export const hedgeDraw = (variant = 0.5): (() => number) => draws(0.99, 0.999, variant);

export interface Setup {
  readonly asker: FactionId;
  readonly ask: AskBody;
  /** Who hears the answer; the two of them by default. */
  readonly audience?: readonly FactionId[];
  readonly channel?: string;
  readonly kind?: "group" | "pair" | "table";
  readonly own?: Own;
  readonly random?: () => number;
  readonly said?: readonly StatedIntention[];
  readonly state?: GameState;
  readonly room?: boolean;
  /** Answer under the scenario's voices exactly as shipped, instead of the fixture world that forces lies on. */
  readonly shipped?: boolean;
}

/**
 * The fixture world of the lie tests: the scenario's own voices with `choice.lies` ON. The shipped data has it on too; the fixture keeps the lie tests
 * independent of the data.
 */
export const withLiesOn = (rules: VoicesRules): VoicesRules => ({ ...rules, choice: { ...rules.choice, lies: true } });

/** What `self` answers, from its own view of `state`. */
export function answered(scenario: Scenario, self: FactionId, setup: Setup): Given {
  const state = setup.state ?? board(scenario);
  const view = treatyViewFor(scenario, state, self);
  const question: Question = {
    ask: setup.ask,
    asker: setup.asker,
    audience: setup.audience ?? [self, setup.asker],
    channel: setup.channel ?? "pair:test",
    channelKind: setup.kind ?? "pair",
    message: "1"
  };
  return answerQuestion(
    view,
    (setup.shipped === true ? scenario.voices : withLiesOn(scenario.voices as VoicesRules)) as never,
    self,
    question,
    setup.own ?? { orders: [] },
    setup.said ?? [],
    setup.random ?? tell(),
    setup.room
  );
}

/** A move of one of `self`'s armies into ground held by `victim`, if the board has one. */
export function attackOn(
  scenario: Scenario,
  state: GameState,
  self: FactionId,
  victim: FactionId
): MoveOrder | undefined {
  for (const unit of Object.values(state.units)) {
    if (unit.factionId !== self) continue;
    const found = legalMoves(scenario, state, unit).find((order) => {
      const control = state.control[order.to];
      return control?.kind === "controlled" && control.factionId === victim;
    });
    if (found !== undefined) return found;
  }
  return undefined;
}

/** A plan as the answer engine makes it: from the channel's view of the computer's own, and nothing else. */
export function planFor(
  scenario: Scenario,
  state: GameState,
  self: FactionId,
  asker: FactionId,
  ask: AskBody,
  own: Own,
  audience: readonly FactionId[],
  spread: number,
  kind: "group" | "pair" | "table" = "pair"
): Plan {
  return planAnswer(channelViewOf(treatyViewFor(scenario, state, self), audience, kind), self, asker, ask, own, {
    spread
  });
}
