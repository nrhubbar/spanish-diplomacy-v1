import type { FactionId, FrostbiteOutcome, Scenario, TimeRanOutOutcome } from "../engine/types";
import { factionName, territoryName, unitName } from "./text";

/** T6: "Republican Government's time ran out: 3 units held." */
export function describeTimeRanOut(scenario: Scenario, outcome: TimeRanOutOutcome): string {
  const count = outcome.heldUnitCount;
  const held = count === 0 ? "every unit had an order" : `${String(count)} ${count === 1 ? "unit" : "units"} held`;
  return `${factionName(scenario, outcome.factionId)}'s time ran out: ${held}.`;
}

/**
 * The same, said to the person reading: you are told you did not send in time and what stood in your
 * place ("your saved orders were used", or none were saved); the others are told who did not send.
 */
export function describeTimeRanOutFor(scenario: Scenario, outcome: TimeRanOutOutcome, viewer: FactionId, savedOrders: number): string {
  const count = outcome.heldUnitCount;
  const held = count === 0 ? "" : ` ${String(count)} ${count === 1 ? "unit" : "units"} without orders held.`;
  if (outcome.factionId !== viewer) return `${factionName(scenario, outcome.factionId)} did not send orders in time.${held}`;
  return savedOrders === 0
    ? `You did not send orders in time, and no orders were saved.${held}`
    : `You did not send orders in time. Your saved orders were used.${held}`;
}

/** T4: "Durruti Column lost 125 men to frostbite in Arag\u00f3n." */
export function describeFrostbite(scenario: Scenario, outcome: FrostbiteOutcome): string {
  const name = unitName(scenario, outcome.unitId);
  const where = territoryName(scenario, outcome.territoryId);
  return outcome.destroyed === true
    ? `${name} lost ${String(outcome.men)} men to frostbite in ${where} and broke up.`
    : `${name} lost ${String(outcome.men)} men to frostbite in ${where}.`;
}
