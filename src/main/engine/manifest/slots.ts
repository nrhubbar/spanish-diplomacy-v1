import { requireBuilding } from "../lookup";
import type { FactionId, GameState, Scenario } from "../types";

/**
 * How many Manifest slots a faction has now: the scenario's base, plus every `manifest-slots`
 * effect of a building standing in a sub-territory the faction holds, up to the scenario's most
 * (the design allows two). Losing the building loses the slot.
 */
export function slotCount(scenario: Scenario, state: Pick<GameState, "subTerritories">, factionId: FactionId): number {
  const rules = scenario.manifest;
  if (rules === undefined) return 0;
  let slots = rules.slots.base;
  for (const sub of scenario.subTerritories) {
    const site = state.subTerritories[sub.id];
    if (site?.holder !== factionId) continue;
    for (const buildingId of site.buildings) {
      for (const effect of requireBuilding(scenario, buildingId).effects) {
        if (effect.kind === "manifest-slots") slots += effect.slots;
      }
    }
  }
  return Math.min(rules.slots.max, slots);
}
