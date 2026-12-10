import { upkeepProblem } from "../../engine/economy/upkeep";
import { compareIds } from "../../engine/board";
import { requireUnitDefinition } from "../../engine/units/lookup";
import { priceReplenishments, replenishProblem, replenishQuote } from "../../engine/recruitment/replenish";
import type { ReplenishOrder, UnitId } from "../../engine/types";
import { balanceLeft, starves } from "./spending";
import type { OrderPlanner } from "./planner";

/** Replenish only units missing at least this share of their men, or demoralized (design note: keeps small top-ups from eating the Recruit budget). */
const minimumMissingShare = 0.2;

/**
 * The computer player's Replenish orders. Every own unit with no other order that may
 * replenish where it stands and is demoralized or missing a fifth of its men or more is
 * replenished, the worst off first, while the balance lasts. A battle cancels the order with a
 * refund, so units near the front are not skipped. No random draws.
 */
export const planReplenishment: OrderPlanner<ReplenishOrder> = ({
  factionId,
  memory,
  planned,
  random,
  scenario,
  state
}) => {
  if (scenario.recruitment === undefined || scenario.rules.recruitment === "none") return [];
  const ordered = new Set<UnitId>(planned.flatMap((order) => ("unitId" in order ? [order.unitId] : [])));
  const candidates = Object.values(state.units)
    .filter(
      (unit) =>
        unit.factionId === factionId && !ordered.has(unit.id) && replenishProblem(scenario, state, unit) === undefined
    )
    .flatMap((unit) => {
      const quote = replenishQuote(scenario, state, unit);
      if (quote === undefined) return [];
      const full = requireUnitDefinition(scenario, state.raised, unit.id).fullStrength;
      const missing = (full - unit.strength) / full;
      return unit.morale.demoralized || missing >= minimumMissingShare ? [{ missing, quote, unit }] : [];
    })
    .sort(
      (left, right) =>
        Number(right.unit.morale.demoralized) - Number(left.unit.morale.demoralized) ||
        right.missing - left.missing ||
        compareIds(left.unit.id, right.unit.id)
    );
  // Priced in turn against the faction's carry, as reveal pays them; one it cannot afford is skipped.
  const balance = balanceLeft({ factionId, memory, planned, random, scenario, state });
  const priced = priceReplenishments(
    scenario,
    state,
    factionId,
    candidates.map((candidate) => candidate.unit),
    balance
  );
  // Never into a shortage.
  return priced.entries.reduce<readonly ReplenishOrder[]>((orders, entry) => {
    const order: ReplenishOrder = { factionId, kind: "replenish", unitId: entry.unitId };
    const before = [...planned, ...orders];
    return entry.affordable &&
      upkeepProblem(scenario, state, factionId, [...before, order]) === undefined &&
      !starves({ factionId, scenario, state }, before, order)
      ? [...orders, order]
      : orders;
  }, []);
};
