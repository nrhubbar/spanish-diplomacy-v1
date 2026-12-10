import type { AirBattleOutcome, AirBattleRow, BattleOutcome, Scenario, TurnOutcome } from "../../engine/types";
import { type MessageKey, t } from "../../i18n";
import "../../i18n/en/air";
import { glyphs } from "../words/glyphs";
import { signed } from "./odds";
import type { RollLedgerData, RollLedgerRow } from "./rollLedger";
import { factionName, listNames, territoryName, unitName } from "../words/names";

/**
 * The air battle on a battle card, as the d20 battle's roll is shown: the one die, both
 * sides' aircraft and AA in one ledger (plus helps the attacker), the score, the table's rows with
 * the one it hit, who got Air Support, who was driven off and who was lost. Pure; `screens/report/BattleAir.tsx` draws it.
 */

/** The air battle fought before a battle: the one over its territory with the same attacker. Meetings on the road have none. */
export function airBattleFor(outcomes: readonly TurnOutcome[], battle: BattleOutcome): AirBattleOutcome | undefined {
  const { site } = battle;
  if (site.kind === "meeting") return undefined;
  return outcomes.find(
    (outcome): outcome is AirBattleOutcome =>
      outcome.kind === "air-battle" &&
      outcome.territoryId === site.territoryId &&
      outcome.input.attacker.factionId === battle.attackerFactionId
  );
}

/** One row of the air battle table, as the card lists it. */
export interface AirBandView {
  /** "Defenders get Air Support. Attackers lose one aircraft." */
  readonly effect: string;
  readonly hit: boolean;
  readonly name: string;
  /** "9-12". */
  readonly range: string;
}

export interface AirBattleView {
  readonly bands: readonly AirBandView[];
  /** "−2, counted as 0" when the score had to be kept on the table. */
  readonly clamp: string | undefined;
  readonly die: number;
  readonly ledger: RollLedgerData;
  /** What the air battle did to each side: its losses, and its Air Support. */
  readonly results: readonly string[];
  readonly score: number;
}

type Role = "attacker" | "defender";

const missionKeys = { patrol: "air.onPatrol", support: "air.onSupport" } as const satisfies Readonly<
  Record<string, MessageKey>
>;
const roleKeys = { attacker: "air.attackers", defender: "air.defenders" } as const satisfies Readonly<
  Record<Role, MessageKey>
>;

function ledgerOf(scenario: Scenario, { input, territoryId }: AirBattleOutcome): RollLedgerData {
  const rows = (role: Role, sign: 1 | -1): readonly RollLedgerRow[] => [
    ...input[role].aircraft.map((aircraft) => ({
      label: `${t(missionKeys[aircraft.mission], { unit: unitName(scenario, aircraft.unitId) })} ${glyphs.dot} ${t(roleKeys[role])}`,
      value: sign * aircraft.airRoll
    })),
    ...(input[role].antiAir > 0
      ? [
          {
            label: `${t("air.antiAir", { territory: territoryName(scenario, territoryId) })} ${glyphs.dot} ${t(roleKeys[role])}`,
            value: sign * input[role].antiAir
          }
        ]
      : [])
  ];
  const all = [...rows("attacker", 1), ...rows("defender", -1)];
  return { rows: all.filter((row) => row.value !== 0), total: all.reduce((sum, row) => sum + row.value, 0) };
}

const bandKeys = {
  attacker: { driven: "air.bandAttackersDriven", lose: "air.bandAttackersLose", support: "air.bandAttackersSupport" },
  defender: { driven: "air.bandDefendersDriven", lose: "air.bandDefendersLose", support: "air.bandDefendersSupport" }
} as const satisfies Readonly<Record<Role, Readonly<Record<string, MessageKey>>>>;

/** Whose Air Support a row gives, and what becomes of the other side's aircraft. */
function bandEffect({ aircraftLost, support }: AirBattleRow): string {
  const lost = (["attacker", "defender"] as const)
    .filter((role) => aircraftLost[role] > 0)
    .map((role) => t(bandKeys[role].lose, { count: aircraftLost[role] }));
  if (support === "none")
    return [t("air.bandNoSupport"), ...(lost.length === 0 ? [t("air.bandAllHome")] : lost)].join(" ");
  const loser = support === "attacker" ? "defender" : "attacker";
  return [t(bandKeys[support].support), ...(lost.length === 0 ? [t(bandKeys[loser].driven)] : lost)].join(" ");
}

/** The table's rows, each with its range of scores and what it gives. */
export function airBands(table: readonly AirBattleRow[], score: number): readonly AirBandView[] {
  return table.map((row, index) => {
    const from = (table[index - 1]?.upTo ?? -1) + 1;
    return {
      effect: bandEffect(row),
      hit: score >= from && score <= row.upTo,
      name: row.name,
      range: from === row.upTo ? String(from) : `${String(from)}\u2013${String(row.upTo)}`
    };
  });
}

/** "+3 x 2 aircraft = +6": the support that counted, per aircraft when they add the same. */
function supportSum({ input, support }: AirBattleOutcome, role: Role): string {
  const { roll, unitIds } = support[role];
  const each = input[role].aircraft
    .filter((aircraft) => unitIds.includes(aircraft.unitId))
    .map((aircraft) => aircraft.supportRoll);
  const most = Math.max(...each);
  const count = unitIds.length;
  return each.every((value) => value === most)
    ? t("air.supportEach", { count, each: String(most), total: String(roll) })
    : t("air.supportFrom", { count, total: String(roll) });
}

/** What the air battle did to one side: the aircraft it lost, then its Air Support or what became of its other aircraft. */
function sideResults(scenario: Scenario, outcome: AirBattleOutcome, role: Role): readonly string[] {
  const { aircraft } = outcome.input[role];
  const { support } = outcome.result.row;
  // A side can be several factions: each is named by its own aircraft.
  const owners = (some: typeof aircraft): readonly string[] => [
    ...new Set(some.map((entry) => factionName(scenario, entry.factionId)))
  ];
  const lost = aircraft.filter(({ unitId }) => outcome.aircraftLost.includes(unitId));
  const left = aircraft.filter(({ unitId }) => !outcome.aircraftLost.includes(unitId));
  const losses = lost.map((entry) =>
    t("air.shotDown", { side: factionName(scenario, entry.factionId), unit: unitName(scenario, entry.unitId) })
  );
  if (support === role) {
    const counts =
      outcome.support[role].roll > 0
        ? t(role === "attacker" ? "air.supportAttack" : "air.supportDefence", {
            sides: listNames(owners(aircraft.filter(({ unitId }) => outcome.support[role].unitIds.includes(unitId)))),
            sum: supportSum(outcome, role)
          })
        : t("air.wonNoSupport", {
            side:
              aircraft.length === 0 ? factionName(scenario, outcome.input[role].factionId) : listNames(owners(aircraft))
          });
    return [...losses, counts];
  }
  return [
    ...losses,
    ...owners(left).flatMap((name) => {
      const theirs = left.filter((entry) => factionName(scenario, entry.factionId) === name);
      const other = lost.some((entry) => factionName(scenario, entry.factionId) === name);
      const away =
        support === "none" ? (other ? "air.homeOther" : "air.home") : other ? "air.drivenOther" : "air.driven";
      return [
        t(away, { side: name }),
        ...(theirs.some((entry) => entry.mission === "support") ? [t("air.noSupportGiven", { side: name })] : [])
      ];
    })
  ];
}

/** The card's view of an air battle. */
export function airBattleView(scenario: Scenario, outcome: AirBattleOutcome): AirBattleView {
  const { die, modifier, score } = outcome.result;
  const raw = die + modifier;
  return {
    bands: airBands(scenario.air?.battleTable ?? [], score),
    clamp:
      raw === score ? undefined : t("air.clamp", { raw: raw < 0 ? signed(raw) : String(raw), score: String(score) }),
    die,
    ledger: ledgerOf(scenario, outcome),
    results: (["attacker", "defender"] as const).flatMap((role) => sideResults(scenario, outcome, role)),
    score
  };
}
