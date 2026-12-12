import { itemOf } from "../../engine/manifest/items";
import type { CombatModifier, Scenario } from "../../engine/types";
import { signedTenths } from "../words/numbers";
import { weatherModifierName } from "../words/weather";
import { t } from "../../i18n";
import "../../i18n/en/common";

/** The odds and the battle's modifiers in words, for the forecast, the report's ledgers and the Rules page. */

/** A chance as a whole percentage: 0.5 is "50%". */
export function percent(chance: number): string {
  return `${String(Math.round(chance * 100))}%`;
}

export type OddsTone = "good" | "even" | "poor" | "safe";

/** How a take chance reads at a glance; the words always carry the number too. */
export function chanceTone(chance: number): OddsTone {
  if (chance >= 2 / 3) return "good";
  return chance <= 1 / 3 ? "poor" : "even";
}

/** Signed roll change as printed, to a tenth: "+1", "-2" (with a true minus sign), "0". */
export function signed(value: number): string {
  return value === 0 ? "0" : signedTenths(value);
}

/** A general's trait by its own name, read from the scenario when it is at hand. */
function traitName(
  traitId: Extract<CombatModifier, { readonly kind: "trait" }>["traitId"],
  scenario?: Scenario
): string {
  return scenario?.generalTraits.find((trait) => trait.id === traitId)?.name ?? traitId.replace(/-/g, " ");
}

/**
 * A modifier by name, as the battle breakdown lists it. Defender bonuses read as the bonus
 * ("Dug in level 1 (+2)", "Popular resistance +1"); the roll column shows their effect on the die.
 */
/** A modifier's name; with the scenario, unit bonuses name their unit type. */
export function modifierName(modifier: CombatModifier, scenario?: Scenario): string {
  switch (modifier.kind) {
    case "dug-in":
      // The works' level in pips, then what it is worth for the defender on the die.
      return t("common.mod.dugIn", { bonus: String(-modifier.roll), level: modifier.level });
    case "faction":
      return `${modifier.name} +${String(Math.abs(modifier.roll))}`;
    case "odds-overflow":
      return t("common.mod.beyond");
    case "odds-halving":
      return t("common.mod.below", { count: modifier.halvings });
    case "general":
      return t("common.mod.general");
    case "trait":
      return t("common.mod.trait", { trait: traitName(modifier.traitId, scenario) });
    case "barricades":
      return t("common.mod.barricades");
    case "unit-bonus":
      return scenario?.index.unitTypes.get(modifier.unitTypeId)?.name ?? t("common.mod.supportingArms");
    case "fatigue":
      return t(modifier.role === "attack" ? "common.mod.fatigued" : "common.mod.defendersFatigued");
    case "weather":
      return weatherModifierName(modifier.weatherId);
    case "amphibious":
      return t("common.mod.amphibious");
    case "at-sea":
      return t("common.mod.atSea");
    case "pass":
      return `${modifier.name} pass`;
    case "air-support":
      return t(modifier.role === "attack" ? "common.mod.bomber" : "common.mod.bomberDefender");
    case "building":
      return t("common.mod.fortifications");
    case "item":
      return scenario === undefined
        ? t("common.mod.item")
        : (itemOf(scenario, modifier.itemId)?.name ?? t("common.mod.item"));
  }
}
