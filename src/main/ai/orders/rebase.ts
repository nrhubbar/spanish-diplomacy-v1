import { flightRange } from "../../engine/units/lookup";
import { targetsFor } from "../../engine/actions";
import { heldWholeByAnother, territoriesWithin } from "../../engine/air/pieces";
import { compareIds } from "../../engine/board";
import { isContested } from "../../engine/partition/holders";
import type { FactionId, GameState, MoveOrder, Scenario, TerritoryId } from "../../engine/types";
import type { OrderPlanner } from "./planner";

/** Ground another faction holds some of (contested, or held whole by another): where missions fly. */
function hostile(scenario: Scenario, state: GameState, territoryId: TerritoryId, factionId: FactionId): boolean {
  return isContested(scenario, state, territoryId) || heldWholeByAnother(scenario, state, territoryId, factionId);
}

/**
 * Aircraft the earlier planners left without an order rebase toward the war. Each
 * goes, by a Move the engine offers it (`targetsFor`: a base of its side in range, with what its
 * type needs there), to the base from which the most hostile territories lie in its range, when
 * that is more than from where it stands. Ties keep scenario order; aircraft go in id order, never
 * by the move planner's random source.
 */
export const planRebases: OrderPlanner<MoveOrder> = ({ factionId, planned, scenario, state }) => {
  if (scenario.air === undefined || scenario.rules.air === "none") return [];
  const ordered = new Set(planned.flatMap((order) => ("unitId" in order ? [order.unitId] : [])));
  const orders: MoveOrder[] = [];
  const aircraft = Object.values(state.units)
    .filter(
      (unit) =>
        unit.factionId === factionId &&
        !ordered.has(unit.id) &&
        flightRange(scenario, state.raised, unit.id) !== undefined
    )
    .sort((a, b) => compareIds(a.id, b.id));
  for (const unit of aircraft) {
    const range = flightRange(scenario, state.raised, unit.id) ?? 0;
    const worth = (base: TerritoryId): number =>
      [...territoriesWithin(scenario, base, range).keys()].filter((id) => hostile(scenario, state, id, factionId))
        .length;
    const bases = targetsFor(scenario, state, factionId, { from: unit.territoryId, kind: "move", unitIds: [unit.id] }, [
      ...planned,
      ...orders
    ]).flatMap((offer) =>
      offer.availability.ok && offer.target.kind === "territory"
        ? [{ to: offer.target.territoryId, worth: worth(offer.target.territoryId) }]
        : []
    );
    const [best] = [...bases].sort((a, b) => b.worth - a.worth);
    if (best === undefined || best.worth <= worth(unit.territoryId)) continue;
    orders.push({ factionId, from: unit.territoryId, kind: "move", to: best.to, unitId: unit.id });
  }
  return orders;
};
