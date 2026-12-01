import type { Resources, Scenario } from "../engine/types";
import { amountText, nothingText } from "./economy";
import { t } from "../i18n";
import "../i18n/en/common";

/** Player-facing wording for recruiting and replenishing in the turn report (X4, X7). */

/** "6 Funds and 1k Manpower", in the scenario's resource order, read through each display scale (EB-12); "nothing" when free. */
export function resourcesLabel(scenario: Scenario, amount: Resources, joiner = " and "): string {
  return amountText(scenario, amount, joiner);
}

export function turnsLabel(turns: number): string {
  return `${String(turns)} ${turns === 1 ? "turn" : "turns"}`;
}

/**
 * B2: what a Replenish pays at reveal: "1 Funds", or, when it owes less than a whole point so
 * far, "under a point, added to later orders" (the faction's carry, D28.3).
 */
export function replenishPriceLabel(scenario: Scenario, paid: Resources): string {
  const label = resourcesLabel(scenario, paid);
  return label === nothingText() ? t("common.underAPoint") : label;
}
