import { requireBuilding, requireDevelopment, requireFaction } from "../../../engine/lookup";
import { subTerritoryYield } from "../../../engine/economy/income";
import { holdsWhole } from "../../../engine/partition/holders";
import type {
  AirBattleAircraft,
  AirBattleOutcome,
  AirMissionOrder,
  AirTurnOutcome,
  RaidFlownOutcome,
  RaidOutcome
} from "../../../engine/types";
import { t } from "../../../i18n";
import "../../../i18n/en/air";
import { amountText, nothingText } from "../../economy/amounts";
import { refusalText } from "../../words/refusals";
import {
  factionLabel,
  type ReportLineContext,
  type ReportLines,
  subTerritoryLabel,
  territoryLabel,
  unitLabel
} from "./lines";
import { listNames } from "../../words/names";

/**
 * The air outcomes as report sentences. Raids, interceptions, support, grounding and
 * rebasing are public; recon is its flier's own. A raid's income cut is read from the
 * target's development, which is on the board, never from a treasury.
 */

/** The raid table's outcomes as players read them, in the current language. */
export const raidResultNames: Readonly<Record<RaidOutcome, string>> = {
  get "air-eliminated"() {
    return t("air.resultAirEliminated");
  },
  get "building-hit"() {
    return t("air.resultBuildingHit");
  },
  get "income-cut"() {
    return t("air.resultIncomeCut");
  },
  get "nothing-hit"() {
    return t("air.resultNothingHit");
  }
};

/** A flier's name. The row sits under its side's heading, so the side is not named again. */
function flier(context: ReportLineContext, order: Pick<AirMissionOrder, "unitId">): string {
  return unitLabel(context.scenario, order.unitId);
}

/** What the raid did, in a sentence after the raid: "Airfield was hit.", "Its income falls by 4 Funds next turn." */
function raidEffect(context: ReportLineContext, outcome: RaidFlownOutcome): string {
  const { scenario, state } = context;
  switch (outcome.result) {
    case "air-eliminated":
      return t("air.raidShotDown");
    case "nothing-hit":
      return t("air.raidNothing");
    case "income-cut": {
      // As `raidIncomeDelta`, the cut is the site's yield, and only a territory held whole pays any.
      const site = state?.subTerritories[outcome.subTerritoryId];
      const territoryId = scenario.index.subTerritories.get(outcome.subTerritoryId)?.territoryId;
      if (state === undefined || site === undefined || territoryId === undefined) return t("air.raidIncomeSoon");
      if (!holdsWhole(scenario, state, territoryId, site.holder))
        return t("air.raidContested", { territory: territoryLabel(scenario, territoryId) });
      const cut = amountText(scenario, subTerritoryYield(scenario, site), " and ");
      return cut === nothingText() ? t("air.raidNoIncome") : t("air.raidIncome", { amount: cut });
    }
    case "building-hit":
      if (outcome.buildingId !== undefined)
        return t("air.raidBuilding", { building: requireBuilding(scenario, outcome.buildingId).name });
      if (outcome.developmentId !== undefined)
        return t("air.raidDevelopment", { development: requireDevelopment(scenario, outcome.developmentId).name });
      return t("air.raidNoTarget");
  }
}

/** What the air battle did, in sentences: who got Air Support, then each side's losses and the fate of its other aircraft. */
function airResult(
  { scenario }: ReportLineContext,
  { aircraftLost, input, result: { row }, support }: AirBattleOutcome
): readonly string[] {
  // A side can be several factions: each is named by its own aircraft.
  const owners = (aircraft: readonly AirBattleAircraft[]): readonly string[] => [
    ...new Set(aircraft.map(({ factionId }) => factionLabel(scenario, factionId)))
  ];
  const counted =
    row.support === "none"
      ? []
      : input[row.support].aircraft.filter(({ unitId }) =>
          support[row.support as "attacker" | "defender"].unitIds.includes(unitId)
        );
  const winner =
    counted.length === 0 ? t("air.battleNoSupport") : t("air.battleSupport", { sides: listNames(owners(counted)) });
  const fates = (["attacker", "defender"] as const).flatMap((role) => {
    const { aircraft } = input[role];
    const lost = aircraft.filter(({ unitId }) => aircraftLost.includes(unitId));
    const left = aircraft.filter(({ unitId }) => !aircraftLost.includes(unitId));
    return [
      ...lost.map((entry) =>
        t("air.battleLost", { side: factionLabel(scenario, entry.factionId), unit: unitLabel(scenario, entry.unitId) })
      ),
      ...(row.support === role
        ? []
        : owners(left).map((name) => {
            const other = lost.some((entry) => factionLabel(scenario, entry.factionId) === name);
            const key =
              row.support === "none"
                ? other
                  ? "air.homeOther"
                  : "air.home"
                : other
                  ? "air.drivenOther"
                  : "air.driven";
            return t(key, { side: name });
          }))
    ];
  });
  return [winner, ...fates];
}

export const airLines: ReportLines<AirTurnOutcome> = {
  "air-battle": (outcome, context) => {
    const { attacker, defender } = outcome.input;
    const { scenario } = context;
    const battle = t("air.battle", {
      attacker: factionLabel(scenario, attacker.factionId),
      defender: factionLabel(scenario, defender.factionId),
      row: outcome.result.row.name,
      score: String(outcome.result.score),
      territory: territoryLabel(scenario, outcome.territoryId)
    });
    return [battle, ...airResult(context, outcome)].join(" ");
  },
  raid: (outcome, context) => {
    const { scenario } = context;
    const others = outcome.aircraftLost.filter(
      (id) => outcome.result !== "air-eliminated" || id !== outcome.order.unitId
    ).length;
    const raid = t("air.raid", {
      district: subTerritoryLabel(scenario, outcome.subTerritoryId),
      unit: flier(context, outcome.order)
    });
    return [raid, raidEffect(context, outcome), ...(others === 0 ? [] : [t("air.raidLosses", { count: others })])].join(
      " "
    );
  },
  recon: (outcome, context) =>
    t("air.recon", { territory: territoryLabel(context.scenario, outcome.territoryId), turn: outcome.untilTurn }),
  interception: (outcome, { scenario }) =>
    t("air.intercepted", {
      faction: requireFaction(scenario, outcome.factionId).name,
      lost: outcome.lostUnitIds.length,
      territory: territoryLabel(scenario, outcome.territoryId)
    }),
  "air-support": (outcome, context) => {
    const values = {
      territory: territoryLabel(context.scenario, outcome.territoryId),
      unit: flier(context, outcome.order)
    };
    if (outcome.battleIndex === undefined) return t("air.supportNoBattle", values);
    // Only the side that wins the air battle gets Air Support, and at most two aircraft count.
    return outcome.applied === false ? t("air.supportUncounted", values) : t("air.supportGiven", values);
  },
  // The weather is Rain, Mud or Snow at a base without a paved airfield.
  grounded: (outcome, context) =>
    outcome.refusal.code === "grounded-by-weather"
      ? t("air.grounded", { unit: flier(context, outcome.order) })
      : t("air.didNotFly", {
          reason: refusalText(context.scenario, outcome.refusal),
          unit: flier(context, outcome.order)
        }),
  "aircraft-rebased": (outcome, context) =>
    t(outcome.ordered === true ? "air.rebasedOrdered" : "air.rebased", {
      from: territoryLabel(context.scenario, outcome.from),
      to: territoryLabel(context.scenario, outcome.to),
      unit: flier(context, outcome)
    }),
  "aircraft-lost": (outcome, context) =>
    t("air.lostOnGround", { from: territoryLabel(context.scenario, outcome.from), unit: flier(context, outcome) })
};
