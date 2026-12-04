import type { RollSource } from "../../engine/rolls";
import type { FactionId, GameState, Order, Scenario, TurnOutcome } from "../../engine/types";
import { draftForComputers } from "./draft";
import { keepOrBreak } from "./keep";
import type { ReasonRecord } from "../../engine/types";

export { answerUltimatum } from "./answer";
export { draftForComputers } from "./draft";
export { keepOrBreak } from "./keep";
export { markWithReasons, scoredNotices } from "./mark";
export { estimateTreaty, scoreTreaty, verdictOf, decide } from "./score";
export { applyEdit, whatWouldItTake } from "./suggest";
export { treatyViewFor, motivesOf, type TreatyView } from "./facts";
export type * from "../../engine/types";

/**
 * What the computer players do about diplomacy in a turn's planning, after their orders are
 * chosen: each decides keep or break for the promises its orders would break (and so which of
 * its orders stand), then they draft treaties. One call, so the host needs one seam. A
 * scenario without `ai.diplomacy` (or `diplomacy`) is returned untouched and draws nothing.
 */
export interface Diplomatic {
  readonly orders: Readonly<Partial<Record<FactionId, readonly Order[]>>>;
  /** The reason records each computer wrote this turn. */
  readonly records: Readonly<Partial<Record<FactionId, readonly ReasonRecord[]>>>;
  readonly state: GameState;
}

export function planDiplomacy(
  scenario: Scenario,
  state: GameState,
  computers: readonly FactionId[],
  orders: Readonly<Partial<Record<FactionId, readonly Order[]>>>,
  history: Readonly<Partial<Record<FactionId, readonly (readonly TurnOutcome[])[]>>>,
  rolls: RollSource
): Diplomatic {
  if (scenario.ai.diplomacy === undefined || scenario.diplomacy === undefined) return { orders, records: {}, state };
  const n = scenario.factions.length;
  const kept: Partial<Record<FactionId, readonly Order[]>> = {};
  const records: Partial<Record<FactionId, readonly ReasonRecord[]>> = {};
  scenario.factions.forEach((faction, index) => {
    if (!computers.includes(faction.id)) return;
    const decided = keepOrBreak(scenario, state, faction.id, orders[faction.id] ?? [], rolls.computer(state.turnNumber, n + index));
    kept[faction.id] = decided.orders;
    if (decided.records.length > 0) records[faction.id] = decided.records;
  });
  const drafted = draftForComputers({ computers, history, orders: kept, random: (index) => rolls.computer(state.turnNumber, 3 * n + index), scenario, state });
  return { orders: drafted.orders, records, state: drafted.state };
}
export { adviseComputer, type ComputerAdvice } from "./advice";
