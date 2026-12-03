import type { Scenario } from "../engine/types";
import { formatNumber, t } from "../i18n";
import "../i18n/en/rules";
import { signed } from "./odds";

/**
 * U-27: the Rules page, six lines said once, with the numbers from the scenario's own rules so
 * every era reads its own (text audit, section 3, row 27).
 */
export function rulesLines(scenario: Scenario): readonly string[] {
  const { fatigue, modifiers } = scenario.d20;
  return [
    t("rules.odds"),
    t("rules.together"),
    t("rules.digIn", { max: signed(modifiers.worksMax), perTurn: signed(modifiers.worksPerTurn) }),
    t("rules.fatigue", { broken: fatigue.demoralizedLevel, penalty: signed(modifiers.fatigued), tired: fatigue.fatiguedLevel }),
    t("rules.demoralized", { strength: formatNumber(scenario.combat.demoralizationFactor, { style: "percent" }) }),
    t("rules.noOrder")
  ];
}

export function rulesTitle(): string {
  return t("rules.title");
}
