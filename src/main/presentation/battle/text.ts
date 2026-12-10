import { citiesIn } from "../../engine/lookup";
import { deriveSeed } from "../../engine/random";
import type { BattleOutcome, Scenario, TerritoryId, UnitId } from "../../engine/types";
import { formatNumber, t } from "../../i18n";
import "../../i18n/en/battle";
import { resultKeyOf } from "./grades";
import { type BattleGroup, changedHands, menLost, sideFactions, sideLosses } from "./battles";
import { glyphs } from "../words/glyphs";
import { leftEmptyLine, outcomeLine, type OutcomeValues } from "../report/outcomeText";
import { factionName, listNames, territoryName } from "../words/names";

/** Turn-report words for battles: places, flavor values, headlines, and the summary line. */

export function formatMen(men: number): string {
  return formatNumber(men);
}

/** "the road between Toledo and Madrid", for meeting battles fought between two territories. */
export function roadName(scenario: Scenario, between: readonly [TerritoryId, TerritoryId]): string {
  return t("battle.road", { places: listNames(between.map((id) => territoryName(scenario, id))) });
}

/** Where a battle was fought, as a place name for headings and flavor text. */
export function placeName(scenario: Scenario, battle: BattleOutcome): string {
  const { site } = battle;
  return site.kind === "meeting" ? roadName(scenario, site.between) : territoryName(scenario, site.territoryId);
}

/** The placeholder values `outcomeLine` needs for one battle (H's contract). */
export function flavorValues(scenario: Scenario, battle: BattleOutcome): OutcomeValues {
  const { site } = battle;
  const territoryId = site.kind === "meeting" ? undefined : site.territoryId;
  const city = territoryId === undefined ? undefined : citiesIn(scenario, territoryId)[0];
  const origins = [...new Set(battle.attacker.armies.map((army) => army.from))].filter((id) => id !== territoryId);
  const defenderIds = new Set(battle.defender.armies.map((army) => army.unitId));
  const retreat = battle.retreats.find((entry) => defenderIds.has(entry.unitId));
  return {
    losses: sideLosses(battle, battle.attacker),
    territory: placeName(scenario, battle),
    ...(city === undefined ? {} : { city: city.name }),
    ...(origins.length === 1 && origins[0] !== undefined ? { origin: territoryName(scenario, origins[0]) } : {}),
    ...(retreat === undefined ? {} : { retreat: territoryName(scenario, retreat.to) })
  };
}

/** A game's public id as a number, so its battle lines read the same on every screen. Nothing to do with its dice. */
export function flavorKey(gameId: string): number {
  return [...Array(gameId.length).keys()].reduce(
    (hash, index) => (Math.imul(hash, 31) + gameId.charCodeAt(index)) >>> 0,
    7
  );
}

/** A stable seed for a battle's flavor line, from the game, the turn and the battle, so a replay of the same game reads the same. */
export function flavorSeed(gameSeed: number, turnNumber: number, index: number): number {
  return deriveSeed(gameSeed, turnNumber, index);
}

/** Text that starts with a lower-case place phrase ("the road between...") reads as a sentence. */
export function sentenceCase(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** "8:1" for odds, but the table column caps at 6:1 and column 0 is everything below 1:1. */
export function columnLabel(column: number): string {
  return column === 0 ? t("battle.columnBelow") : t("battle.column", { column: String(column) });
}

/** Who holds the place now, in one line. */
export function occupationLine(scenario: Scenario, battle: BattleOutcome): string {
  const { site } = battle;
  if (site.kind === "meeting") {
    return site.winner === undefined
      ? t("battle.roadNone")
      : t("battle.roadWon", { side: factionName(scenario, site.winner) });
  }
  const place = territoryName(scenario, site.territoryId);
  switch (site.occupation.kind) {
    case "held":
      return t("battle.held", {
        place,
        sides: listNames(sideFactions(battle.defender).map((id) => factionName(scenario, id)))
      });
    case "taken":
      return t("battle.taken", { place, side: factionName(scenario, site.occupation.factionId) });
    case "left-empty":
      return t("battle.leftEmpty", { place });
  }
}

/** Armies a battle destroyed, outright or by surrender. */
export function lostArmies(battle: BattleOutcome): readonly UnitId[] {
  return [...battle.losses.filter((loss) => loss.destroyed).map((loss) => loss.unitId), ...battle.surrenderedUnitIds];
}

/** The line at the top of the report: "3 battles · 1 territory changed hands · 1,240 men lost". */
export function battleSummary(groups: readonly BattleGroup[]): string {
  const battles = groups.flatMap((group) => group.battles.map((entry) => entry.battle));
  const taken = groups.filter((group) => changedHands(group)).length;
  const men = menLost(battles);
  const destroyed = battles.reduce((sum, battle) => sum + lostArmies(battle).length, 0);
  const shaken = battles.reduce((sum, battle) => sum + battle.demoralizedUnitIds.length, 0);
  return [
    t("battle.summaryBattles", { count: groups.length }),
    ...(taken > 0 ? [t("battle.summaryTaken", { count: taken })] : []),
    ...(men > 0 ? [t("battle.summaryMen", { count: men })] : []),
    ...(destroyed > 0 ? [t("battle.summaryDestroyed", { count: destroyed })] : []),
    ...(shaken > 0 ? [t("battle.summaryDemoralized", { count: shaken })] : [])
  ].join(` ${glyphs.dot} `);
}

/**
 * The card's one dispatch line. It agrees with the headline: a line that says the attackers took
 * the place is used only when they did, and a place left empty (tied claimants all
 * returned) has lines of its own.
 */
export function cardFlavor(scenario: Scenario, battle: BattleOutcome, seed: number): string {
  const values = flavorValues(scenario, battle);
  const { site } = battle;
  if (site.kind !== "meeting" && site.occupation.kind === "left-empty")
    return sentenceCase(leftEmptyLine(values, seed));
  const taken = site.kind !== "meeting" && site.occupation.kind === "taken";
  return sentenceCase(outcomeLine(resultKeyOf(scenario, battle), values, seed, taken));
}
