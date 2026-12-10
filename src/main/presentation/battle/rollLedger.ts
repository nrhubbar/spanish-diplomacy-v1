import type { PlannedAir, PlannedAirResult } from "../../engine/air/groundSupport";
import type { CombatModifier, GeneralId, Scenario } from "../../engine/types";
import { requireBuilding, requireGeneral } from "../../engine/lookup";
import { t } from "../../i18n";
import "../../i18n/en/air";
import "../../i18n/en/card";
import { aircraftCount } from "../words/counts";
import { modifierName, percent, signed } from "./odds";

/** One line of a roll ledger: what changes the attacker's die, and by how much. */
export interface RollLedgerRow {
  /** What the value is made of, as a fold-out under the label. */
  readonly details?: { readonly lines: readonly string[]; readonly summary: string };
  readonly label: string;
  /** Beside the label, smaller: what kind of number the value is. */
  readonly note?: string;
  readonly value: number;
}

export interface RollLedgerData {
  readonly rows: readonly RollLedgerRow[];
  readonly total: number;
}

function generalName(scenario: Scenario, id: GeneralId): string {
  return requireGeneral(scenario, id).name;
}

function traitName(scenario: Scenario, id: Extract<CombatModifier, { readonly kind: "trait" }>["traitId"]): string {
  const trait = scenario.generalTraits.find((candidate) => candidate.id === id);
  if (trait === undefined) throw new Error(`The scenario has no general trait "${id}".`);
  return trait.name;
}

/** What changed the roll, by name; the ledger prints the signed number beside it. */
export function effectName(modifier: CombatModifier, scenario: Scenario): string {
  switch (modifier.kind) {
    case "general":
      return t("card.roll.general", { general: generalName(scenario, modifier.generalId) });
    case "trait":
      return t("card.roll.trait", {
        general: generalName(scenario, modifier.generalId),
        trait: traitName(scenario, modifier.traitId).toLowerCase()
      });
    case "dug-in":
      return t("card.roll.dugIn", { level: modifier.level });
    case "faction":
      return modifier.name;
    case "fatigue":
      return t(modifier.role === "attack" ? "card.roll.attackersFatigued" : "card.roll.defendersFatigued");
    case "building":
      return requireBuilding(scenario, modifier.buildingId).name;
    case "unit-bonus":
      return t(modifier.role === "attack" ? "card.roll.forAttackers" : "card.roll.forDefenders", {
        name: modifierName(modifier, scenario)
      });
    case "pass":
      return t("card.roll.pass", { name: modifierName(modifier) });
    case "air-support": {
      const count = modifier.unitIds.length;
      const aircraft = count === 0 ? t("card.missionSupport") : t("air.ledgerSupportCount", { count });
      return modifier.role === "attack" ? aircraft : t("air.ledgerDefenders", { name: aircraft });
    }
    default:
      return modifierName(modifier, scenario);
  }
}

/** To tenths, as the ledgers print averages. */
function toTenth(value: number): number {
  return Math.round(value * 10) / 10;
}

/** "Defender commands the air, 15%: the defenders' Air Support; you lose one aircraft". */
function airResultLine({ aircraftLost, chance, name, roll, support }: PlannedAirResult): string {
  const gives =
    roll > 0
      ? t("air.ledgerYours", { roll: signed(roll) })
      : support === "defender"
        ? t("air.ledgerTheirs")
        : t("air.ledgerNone");
  const values = { chance: percent(chance), gives, name };
  return aircraftLost === 0
    ? t("air.ledgerResult", values)
    : t("air.ledgerResultLoss", { ...values, aircraft: aircraftCount(aircraftLost) });
}

/**
 * The ledger with planned Air Support that an air battle decides: its average to tenths,
 * and the table's results with their chances folded out. Unopposed support is among the battle's
 * modifiers already, so the ledger stays as it is.
 */
export function withPlannedAir(
  scenario: Scenario,
  ledger: RollLedgerData,
  air: PlannedAir | undefined
): RollLedgerData {
  if (air?.results === undefined) return ledger;
  const row: RollLedgerRow = {
    details: { lines: air.results.map(airResultLine), summary: t("air.ledgerResults") },
    label: effectName(air.modifier, scenario),
    note: t("air.ledgerAverage"),
    value: toTenth(air.average)
  };
  return { rows: [...ledger.rows, row], total: toTenth(ledger.total + row.value) };
}

/** Every effect on the attacker's roll as one ledger, without those that change nothing. Plus helps the attacker, whoever reads it. */
export function rollLedger(scenario: Scenario, modifiers: readonly CombatModifier[]): RollLedgerData {
  const rows = modifiers
    .filter((modifier) => modifier.roll !== 0)
    .map((modifier) => ({ label: effectName(modifier, scenario), value: modifier.roll }));
  return { rows, total: rows.reduce((sum, row) => sum + row.value, 0) };
}
