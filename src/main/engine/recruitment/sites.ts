import { capitalOf, requireUnitType, subTerritoriesOf } from "../lookup";
import { itemRecruitSlots } from "../manifest/effects";
import { isContested } from "../partition/holders";
import type {
  BuildingId,
  FactionId,
  GameState,
  RecruitmentRefusal,
  Scenario,
  TerritoryId,
  TrainingItem
} from "../types";

/**
 * Where a faction may recruit and train: the site rules the order validator, the engine parts,
 * the Recruit tab and the computer player all ask, so the pane never offers what the engine would
 * refuse.
 */

/** The faction controls the territory, and holds its capital sub-territory. */
export function holdsTerritory(
  scenario: Scenario,
  state: Pick<GameState, "control" | "subTerritories">,
  factionId: FactionId,
  territoryId: TerritoryId
): boolean {
  const control = state.control[territoryId];
  if (control?.kind !== "controlled" || control.factionId !== factionId) return false;
  const capital = capitalOf(scenario, territoryId);
  return capital === undefined || state.subTerritories[capital]?.holder === factionId;
}

/** Why the faction cannot recruit in this territory at all, or undefined when it can. */
export function recruitSiteProblem(
  scenario: Scenario,
  state: GameState,
  factionId: FactionId,
  territoryId: TerritoryId
): RecruitmentRefusal | undefined {
  if (scenario.recruitment === undefined) return { code: "recruiting-unavailable" };
  if (isContested(scenario, state, territoryId)) return { code: "recruit-contested", territoryId };
  if (!holdsTerritory(scenario, state, factionId, territoryId)) return { code: "recruit-not-held", territoryId };
  return undefined;
}

/** The buildings standing in the territory's capital sub-territory now. */
export function capitalBuildings(
  scenario: Scenario,
  state: Pick<GameState, "subTerritories">,
  territoryId: TerritoryId
): readonly BuildingId[] {
  const capital = capitalOf(scenario, territoryId);
  return capital === undefined ? [] : (state.subTerritories[capital]?.buildings ?? []);
}

/** Recruit orders the territory may take this turn: the scenario's number plus `recruit-slots` for every level in its sub-territories. */
export function recruitSlots(
  scenario: Scenario,
  state: Pick<GameState, "subTerritories"> & Partial<Pick<GameState, "control" | "manifest">>,
  territoryId: TerritoryId
): number {
  const base = scenario.recruitment?.maxPerTerritory ?? 0;
  const sites = subTerritoriesOf(scenario, territoryId).flatMap((sub) => state.subTerritories[sub.id] ?? []);
  const items =
    state.control === undefined
      ? 0
      : itemRecruitSlots(
          scenario,
          { control: state.control, ...(state.manifest === undefined ? {} : { manifest: state.manifest }) },
          territoryId
        );
  return scenario.development.reduce((total, track) => {
    const levels = sites.reduce((sum, site) => sum + (site.development[track.id] ?? 0), 0);
    return total + levels * track.effects.reduce((sum, effect) => sum + effect.extra, 0);
  }, base + items);
}

/** Whether a unit in training gains a turn here: not in contested ground, unless its type trains on there (militia). */
export function trainsOn(scenario: Scenario, state: GameState, item: TrainingItem): boolean {
  return (
    !isContested(scenario, state, item.territoryId) ||
    requireUnitType(scenario, item.typeId).effects.some((effect) => effect.kind === "trains-in-contested")
  );
}
