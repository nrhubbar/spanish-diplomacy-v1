import { unitKind } from "../units/lookup";
import { haveFought } from "../fought";
import { holdsBuildingIn } from "../movement/requirements";
import { capitalOf, neighborsOf, requireFaction, subTerritoriesOf } from "../lookup";
import { clauseFactions, diplomacyOf } from "../diplomacy/state";
import { trustOf } from "../diplomacy/trust";
import { holderOf, holdsWhole } from "../partition/holders";
import type {
  BuildingId,
  Clause,
  ClauseType,
  FactionId,
  GameState,
  ManifestCondition,
  ManifestLeaf,
  PactRecord,
  PactType,
  Scenario,
  TerritoryId,
  Treaty,
  UnitTypeId
} from "../types";
import { entryOf, itemOf } from "./items";

/**
 * Manifesting's conditions, judged against a state: the start of the turn for an order, the turn's
 * own draft for a bypass. Each is a fact about the faction and the map, never about chance.
 */

/** Whether the faction controls the territory. */
export function controls(state: Pick<GameState, "control">, factionId: FactionId, territoryId: TerritoryId): boolean {
  const control = state.control[territoryId];
  return control?.kind === "controlled" && control.factionId === factionId;
}

/**
 * Whether the faction holds the territory for Manifest purposes: it holds the capital part, or,
 * where the territory has no parts, controls it. A side that only contests someone else's ground
 * (holds parts but not the capital) does not; a rising that holds its own capital in contested
 * ground does.
 */
export function holdsPlace(
  scenario: Scenario,
  state: Pick<GameState, "control" | "subTerritories">,
  factionId: FactionId,
  territoryId: TerritoryId
): boolean {
  const capital = capitalOf(scenario, territoryId);
  return capital === undefined
    ? controls(state, factionId, territoryId)
    : state.subTerritories[capital]?.holder === factionId;
}

/** Whether a sub-territory the faction holds, in the territory (anywhere when absent), has an airbase. */
function holdsAirfield(
  scenario: Scenario,
  state: Pick<GameState, "subTerritories">,
  factionId: FactionId,
  territoryId: TerritoryId | undefined
): boolean {
  const airfields = scenario.buildings.filter((building) =>
    building.effects.some((effect) => effect.kind === "airbase" || effect.kind === "all-weather-airbase")
  );
  const places = territoryId === undefined ? scenario.territories.map((territory) => territory.id) : [territoryId];
  return places.some((place) =>
    airfields.some((building) => holdsBuildingIn(scenario, state, factionId, place, building.id))
  );
}

/** Whether the faction holds a sub-territory with the building (or an upgrade of it), in the territory when given. */
function hasBuilding(
  scenario: Scenario,
  state: Pick<GameState, "subTerritories">,
  factionId: FactionId,
  buildingId: BuildingId,
  territoryId: TerritoryId | undefined
): boolean {
  const places = territoryId === undefined ? scenario.territories.map((territory) => territory.id) : [territoryId];
  return places.some((place) => holdsBuildingIn(scenario, state, factionId, place, buildingId));
}

/** The unit types the faction's finished items unlock. */
export function unlockedTypes(
  scenario: Scenario,
  state: Pick<GameState, "manifest">,
  factionId: FactionId
): ReadonlySet<UnitTypeId> {
  const types = new Set<UnitTypeId>();
  for (const itemId of Object.keys(entryOf(state, factionId).done)) {
    for (const effect of itemOf(scenario, itemId as never)?.effects ?? [])
      if (effect.kind === "unlocks-recruit") types.add(effect.unitTypeId);
  }
  return types;
}

/**
 * A side is hostile to the faction when they have fought each other this game, or when it holds
 * ground that was the faction's at the start. Neutral sides are not.
 */
export function isHostile(
  scenario: Scenario,
  state: Pick<GameState, "control" | "fought" | "subTerritories">,
  factionId: FactionId,
  other: FactionId
): boolean {
  if (other === factionId) return false;
  if (haveFought(state, factionId, other)) return true;
  const partitioned = scenario.subTerritories.length > 0;
  return partitioned
    ? scenario.subTerritories.some(
        (sub) => sub.startHolder === factionId && state.subTerritories[sub.id]?.holder === other
      )
    : scenario.territories.some(
        (territory) =>
          territory.initialControl.kind === "controlled" &&
          territory.initialControl.factionId === factionId &&
          controlledBy(state, territory.id, other)
      );
}

function controlledBy(state: Pick<GameState, "control">, territoryId: TerritoryId, factionId: FactionId): boolean {
  const control = state.control[territoryId];
  return control?.kind === "controlled" && control.factionId === factionId;
}

/**
 * A ground army of a hostile side stands in the faction's seat territory, or next to it by a land
 * link. Neighbours across the sea and sides it has no quarrel with do not count: setback items are
 * for real trouble.
 */
function enemyNextToSeat(
  scenario: Scenario,
  state: Pick<GameState, "control" | "fought" | "raised" | "subTerritories" | "units">,
  factionId: FactionId
): boolean {
  const seat = requireFaction(scenario, factionId).seatTerritoryId;
  if (seat === undefined) return false;
  const near = new Set<TerritoryId>([
    seat,
    ...neighborsOf(scenario, seat)
      .filter((neighbor) => neighbor.kind === "land")
      .map((neighbor) => neighbor.territoryId)
  ]);
  return Object.values(state.units).some(
    (unit) =>
      near.has(unit.territoryId) &&
      isHostile(scenario, state, factionId, unit.factionId) &&
      unitKind(scenario, state.raised, unit.id) === "ground"
  );
}

/** The territories a count names: the list, or every territory that counts for victory. */
export function countScope(scenario: Scenario, of: readonly TerritoryId[] | undefined): readonly TerritoryId[] {
  return of ?? scenario.territories.filter((territory) => territory.countsForVictory).map((territory) => territory.id);
}

/** How many of the territories the faction holds whole (every part of a divided one). */
export function wholeCount(
  scenario: Scenario,
  state: Pick<GameState, "control" | "subTerritories">,
  factionId: FactionId,
  of: readonly TerritoryId[] | undefined
): number {
  return countScope(scenario, of).filter((territoryId) => holdsWhole(scenario, state, territoryId, factionId)).length;
}

/** Whether the faction holds any ground in the territory: a part of it, or a share of it while contested. */
export function hasGroundIn(
  scenario: Scenario,
  state: Pick<GameState, "control" | "subTerritories">,
  factionId: FactionId,
  territoryId: TerritoryId
): boolean {
  const subs = subTerritoriesOf(scenario, territoryId);
  if (subs.length > 0) return subs.some((sub) => holderOf(scenario, state.subTerritories, sub.id) === factionId);
  const control = state.control[territoryId];
  return control?.kind === "controlled"
    ? control.factionId === factionId
    : control?.kind === "contested" && control.factionIds.includes(factionId);
}

/** Whether the faction holds any ground anywhere. */
function alive(
  scenario: Scenario,
  state: Pick<GameState, "control" | "subTerritories">,
  factionId: FactionId
): boolean {
  return scenario.territories.some((territory) => hasGroundIn(scenario, state, factionId, territory.id));
}

/**
 * Whether a treaty between the two sides has a clause of the type naming both of them. A treaty is
 * in force from the results that reveal it (so one signed this turn counts at its end) until the
 * income step of its last turn, where the treaty and the pacts it formed end together (both are
 * dropped there when their end turn is reached), so the clause holds at the end of the turn before
 * and not at the end of the last. A clause that forms a pact (non-aggression, joint attack) counts
 * only while both sides are still members of the pact it formed, of its own type, or joined: a side
 * that left it, by notice or by war, no longer keeps it. A breach that brings no war leaves the
 * pact, and so the clause, standing, as the pact rules do. Judged on the whole state, so a secret
 * clause counts for its parties.
 */
function treatyInForce(
  state: Pick<GameState, "diplomacy" | "turnNumber">,
  factionId: FactionId,
  other: FactionId,
  clause: ClauseType
): boolean {
  const diplomacy = diplomacyOf(state);
  const both = (members: readonly FactionId[]): boolean => members.includes(factionId) && members.includes(other);
  const pactHolds = (treaty: Treaty, entry: Clause): boolean => {
    if (entry.type !== "non-aggression" && entry.type !== "joint-attack") return true;
    // The pact this clause formed (of its own type, from this treaty), or the one it joined.
    const joined = entry.type === "non-aggression" ? entry.pactId : undefined;
    const type: PactType = entry.type === "joint-attack" ? "aggression" : (entry.pact ?? "non-aggression");
    const formed = (pact: PactRecord): boolean =>
      joined === undefined ? pact.treatyId === treaty.id && pact.type === type : pact.id === joined;
    return (diplomacy.pacts ?? []).some(
      (pact) => formed(pact) && pact.endTurn >= state.turnNumber && both(pact.members)
    );
  };
  return diplomacy.treaties.some(
    (treaty) =>
      treaty.endTurn >= state.turnNumber &&
      treaty.clauses.some((entry) => entry.type === clause && both(clauseFactions(entry)) && pactHolds(treaty, entry))
  );
}

/** Whether the item is closed to the faction: one of the items that exclude it is finished. */
export function closedBy(
  scenario: Scenario,
  state: Pick<GameState, "manifest">,
  factionId: FactionId,
  itemId: string
): readonly string[] {
  const item = itemOf(scenario, itemId as never);
  const done = entryOf(state, factionId).done;
  return (item?.excludedBy ?? []).filter((excluder) => done[excluder] !== undefined);
}

/** One leaf condition against a state. */
export function leafMet(scenario: Scenario, state: GameState, factionId: FactionId, leaf: ManifestLeaf): boolean {
  switch (leaf.kind) {
    case "item-done":
      return entryOf(state, factionId).done[leaf.itemId] !== undefined;
    case "item-excluded":
      return closedBy(scenario, state, factionId, leaf.itemId).length > 0;
    case "unlocked":
      return unlockedTypes(scenario, state, factionId).has(leaf.unitTypeId);
    case "holds-territory":
      return holdsPlace(scenario, state, factionId, leaf.territoryId);
    case "holds-city":
      return state.cityControl[leaf.cityId] === factionId;
    case "holds-airfield":
      return holdsAirfield(scenario, state, factionId, leaf.territoryId);
    case "has-building":
      return hasBuilding(scenario, state, factionId, leaf.buildingId, leaf.territoryId);
    case "turn-at-least":
      return state.turnNumber >= leaf.turn;
    case "turn-at-most":
      return state.turnNumber <= leaf.turn;
    case "enemy-next-to-seat":
      return enemyNextToSeat(scenario, state, factionId);
    case "holds-count":
      return wholeCount(scenario, state, factionId, leaf.of) >= leaf.count;
    case "side-holds-at-most":
      return wholeCount(scenario, state, leaf.faction, leaf.of) <= leaf.count;
    case "side-alive":
      return alive(scenario, state, leaf.faction ?? factionId);
    case "side-gone":
      return !alive(scenario, state, leaf.faction);
    case "treaty-in-force":
      return treatyInForce(state, factionId, leaf.with, leaf.clause);
    case "trust-at-least": {
      const rules = scenario.diplomacy?.trust;
      return rules !== undefined && trustOf(rules, diplomacyOf(state), leaf.with, factionId) >= leaf.value;
    }
  }
}

/** One condition against a state. */
export function conditionMet(
  scenario: Scenario,
  state: GameState,
  factionId: FactionId,
  condition: ManifestCondition
): boolean {
  return condition.kind === "any-of"
    ? condition.of.some((leaf) => leafMet(scenario, state, factionId, leaf))
    : leafMet(scenario, state, factionId, condition);
}

/** The conditions of the list that do not hold, in order. */
export function unmet(
  scenario: Scenario,
  state: GameState,
  factionId: FactionId,
  conditions: readonly ManifestCondition[]
): readonly ManifestCondition[] {
  return conditions.filter((condition) => !conditionMet(scenario, state, factionId, condition));
}
