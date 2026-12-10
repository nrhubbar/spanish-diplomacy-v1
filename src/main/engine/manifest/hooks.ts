import type { OrderValidationContext, RecruitContext, ReplenishContext, RuleHooks } from "../hooks";
import type { Refusal, ValidationResult } from "../types";
import { gatedTypes, replenishDiscount } from "./effects";
import { unlockedTypes } from "./conditions";
import { manifestRefusal } from "./status";

/** Validates a Manifest order against the start-of-turn state. */
function validateManifest({ order, scenario, state }: OrderValidationContext<"manifest">): ValidationResult {
  const refusal = manifestRefusal(scenario, state, order);
  return refusal === undefined ? { ok: true } : { ok: false, refusal };
}

/** A type some item unlocks is recruited only by a faction that finished one. */
function unlockRequirement({ factionId, scenario, state, unitTypeId }: RecruitContext): readonly Refusal[] {
  if (!gatedTypes(scenario, factionId).has(unitTypeId)) return [];
  return unlockedTypes(scenario, state, factionId).has(unitTypeId)
    ? []
    : [{ code: "manifest-unlock-needed", unitTypeId }];
}

/** Replenish costs less where an item says so. */
function discount({ scenario, state, unitId }: ReplenishContext): ReturnType<NonNullable<RuleHooks["replenishBonus"]>> {
  const factionId = state.units[unitId]?.factionId;
  return { capShare: 0, discount: factionId === undefined ? {} : replenishDiscount(scenario, state, factionId) };
}

/**
 * Manifesting's hooks, collected with the selected modules' when the scenario has a `manifest`
 * block (`hooks.ts`). Roll modifiers, grade changes, prices and recruit slots are read where the
 * rule that uses them is (`engine/manifest/effects.ts`); only the validator and the two cross-area
 * questions below go through the hook table.
 */
export const manifestHooks: RuleHooks = {
  recruitRequirements: unlockRequirement,
  replenishBonus: discount,
  validateOrder: { manifest: validateManifest }
};
