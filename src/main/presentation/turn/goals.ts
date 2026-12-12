import { conditionMet, wholeCount } from "../../engine/manifest/conditions";
import { requireBuilding, requireFaction, requireTerritory, requireUnitType } from "../../engine/lookup";
import type {
  FactionId,
  GameState,
  ManifestCondition,
  ManifestLeaf,
  Scenario,
  VictoryResult
} from "../../engine/types";
import { goalOf, meetsShare, victoryProgress, victoryThresholds } from "../../engine/victory";
import { formatEither, t } from "../../i18n";
import "../../i18n/en/goals";
import "../../i18n/en/summary";
import { clauseNoun, itemName, placesText } from "../manifest/items";
import { factionName } from "../words/names";
import { listNames } from "../words/names";

/**
 * Goals in words: each condition of a side's goal as a thing to do ("hold Madrid",
 * "hold 10 territories"), written so it reads for any side, and how a finished game ended. The
 * engine judges; this only words it.
 */

const territoryName = (scenario: Scenario, id: string): string => requireTerritory(scenario, id as never).name;
const sideName = (scenario: Scenario, id: FactionId): string => requireFaction(scenario, id).name;

/** One leaf as a thing to do. */
function leafWords(scenario: Scenario, leaf: ManifestLeaf, factionId: FactionId): string {
  switch (leaf.kind) {
    case "item-done":
      return t("goals.itemDone", { item: itemName(scenario, leaf.itemId) });
    case "item-excluded":
      return t("goals.itemClosed", { item: itemName(scenario, leaf.itemId) });
    case "unlocked":
      return t("goals.unlocked", { type: requireUnitType(scenario, leaf.unitTypeId).name });
    case "holds-territory":
      return t("goals.holdsTerritory", { territory: territoryName(scenario, leaf.territoryId) });
    case "holds-city":
      return t("goals.holdsCity", { city: scenario.index.cities.get(leaf.cityId)?.name ?? t("goals.aCity") });
    case "holds-airfield":
      return leaf.territoryId === undefined
        ? t("goals.holdsAirfield")
        : t("goals.holdsAirfieldIn", { territory: territoryName(scenario, leaf.territoryId) });
    case "has-building":
      return leaf.territoryId === undefined
        ? t("goals.hasBuilding", { building: requireBuilding(scenario, leaf.buildingId).name })
        : t("goals.hasBuildingIn", {
            building: requireBuilding(scenario, leaf.buildingId).name,
            territory: territoryName(scenario, leaf.territoryId)
          });
    case "turn-at-least":
      return t("goals.turnAtLeast", { turn: leaf.turn });
    case "turn-at-most":
      return t("goals.turnAtMost", { turn: leaf.turn });
    case "enemy-next-to-seat":
      return t("goals.enemyNext", { faction: sideName(scenario, factionId) });
    case "holds-count":
      if (leaf.of === undefined) return t("goals.holdsCount", { count: leaf.count });
      // Every one of the list: "hold Madrid", not "hold 1 of Madrid".
      return leaf.count >= leaf.of.length
        ? t("goals.holdsTerritory", { territory: placesText(scenario, leaf.of) })
        : t("goals.holdsCountOf", { count: leaf.count, places: placesText(scenario, leaf.of) });
    case "side-holds-at-most":
      return leaf.of === undefined
        ? t("goals.sideAtMost", { count: leaf.count, side: sideName(scenario, leaf.faction) })
        : t("goals.sideAtMostOf", {
            count: leaf.count,
            places: placesText(scenario, leaf.of),
            side: sideName(scenario, leaf.faction)
          });
    case "side-alive":
      return leaf.faction === undefined
        ? t("goals.survive")
        : t("goals.sideAlive", { side: sideName(scenario, leaf.faction) });
    case "side-gone":
      return t("goals.sideGone", { side: sideName(scenario, leaf.faction) });
    case "treaty-in-force":
      return t("goals.treaty", { clause: clauseNoun(leaf.clause), side: sideName(scenario, leaf.with) });
    case "trust-at-least":
      return t("goals.trust", { side: sideName(scenario, leaf.with), value: leaf.value });
  }
}

/** One condition of a goal as a thing to do: a leaf, or "A or B". */
export function goalConditionText(scenario: Scenario, condition: ManifestCondition, factionId: FactionId): string {
  return condition.kind === "any-of"
    ? t("goals.anyOf", { options: formatEither(condition.of.map((leaf) => leafWords(scenario, leaf, factionId))) })
    : leafWords(scenario, condition, factionId);
}

/** The share rule, the goal of a side with none of its own, as a thing to do. */
function shareText(scenario: Scenario): string {
  const { cities, territories } = victoryThresholds(scenario);
  return t("goals.share", {
    allCities: scenario.cities.filter((city) => city.countsForVictory).length,
    allTerritories: scenario.territories.filter((territory) => territory.countsForVictory).length,
    cities,
    territories
  });
}

/** Whether the side plays for the share rule, having no goal of its own. */
export function playsForShare(scenario: Scenario, factionId: FactionId): boolean {
  return goalOf(scenario, factionId) === undefined;
}

/** One line of the goal panel: what to do, and whether it holds now. */
export interface GoalLine {
  readonly holds: boolean;
  readonly text: string;
}

/** The side's goal as the panel lists it: each condition with whether it holds, a count with how many are held now. */
export function goalLines(scenario: Scenario, state: GameState, factionId: FactionId): readonly GoalLine[] {
  const goal = goalOf(scenario, factionId);
  if (goal === undefined) {
    const entry = victoryProgress(scenario, state).find((candidate) => candidate.factionId === factionId);
    return [{ holds: entry !== undefined && meetsShare(entry), text: shareText(scenario) }];
  }
  return goal.requires.map((condition) => {
    const text = goalConditionText(scenario, condition, factionId);
    const holds = conditionMet(scenario, state, factionId, condition);
    // A count short of its number says how many are held now ("hold 10 territories (7 now)"); a list to hold whole does not.
    const counted =
      condition.kind === "holds-count" &&
      !holds &&
      (condition.of === undefined || condition.count < condition.of.length);
    return {
      holds,
      text: counted ? t("goals.now", { held: wholeCount(scenario, state, factionId, condition.of), text }) : text
    };
  });
}

/** The side's goal in one sentence, for the Sides list: "Hold 10 territories and hold Madrid." */
export function goalSentence(scenario: Scenario, factionId: FactionId): string {
  const goal = goalOf(scenario, factionId);
  const conditions =
    goal === undefined
      ? shareText(scenario)
      : listNames(goal.requires.map((condition) => goalConditionText(scenario, condition, factionId)));
  const sentence = t(goal?.ends === false ? "goals.lineHoldOut" : "goals.line", { conditions });
  return sentence.charAt(0).toUpperCase() + sentence.slice(1);
}

/** How many of the side's goal's conditions hold now, of how many. */
export function goalCount(
  scenario: Scenario,
  state: GameState,
  factionId: FactionId
): { readonly held: number; readonly of: number } {
  const lines = goalLines(scenario, state, factionId);
  return { held: lines.filter((line) => line.holds).length, of: lines.length };
}

/** The rules of the end, for under the goal panel: the last turn, when there is one. */
export function endRuleText(scenario: Scenario): string {
  return scenario.victory.endTurn === undefined
    ? t("goals.endsWhenHeld")
    : `${t("goals.endsWhenHeld")} ${t("goals.endTurn", { turn: scenario.victory.endTurn })}`;
}

/** A finished game's heading and its one line: who won and why, or that nobody did. */
export function victoryText(
  scenario: Scenario,
  victory: VictoryResult
): { readonly line: string; readonly title: string } {
  const count = victory.factionIds.length;
  const winners = listNames(victory.factionIds.map((id) => factionName(scenario, id)));
  if (count === 0) return { line: t("summary.lastTurnDraw"), title: t("summary.nobodyWins") };
  const title = t(count > 1 ? "summary.shareVictory" : "summary.wins", { winners });
  return {
    line: t(victory.ended === "end-turn" ? "summary.lastTurnWon" : "summary.wonGoal", { count, winners }),
    title
  };
}
