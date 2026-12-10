import { isGeneralUnit } from "../units/lookup";
import { isCapital } from "../economy/catalogue";
import { requireBuilding, requireUnitType, subTerritoriesOf } from "../lookup";
import { holdsBuildingIn } from "../movement/requirements";
import type {
  BuildingId,
  CombatModifier,
  CombatRole,
  FactionId,
  GameState,
  GradeSideEffect,
  ItemId,
  ManifestCondition,
  ManifestEffect,
  ManifestItem,
  Resources,
  ResourceId,
  Scenario,
  SubTerritoryDefinition,
  SubTerritoryId,
  TerritoryId,
  UnitId,
  UnitTypeDefinition,
  UnitTypeId
} from "../types";
import { holdsPlace } from "./conditions";
import { appliesTo, entryOf } from "./items";

/**
 * What finished items do while they stand. The standing modifiers are read from the faction's
 * finished items each time they are asked for (nothing is copied into the state), so the battle
 * report, the planning estimate and the computer player all see the same numbers. Items landed
 * on a turn take effect from the start of the next.
 */

type EffectOf<K extends ManifestEffect["kind"]> = Extract<ManifestEffect, { readonly kind: K }>;

/** A finished item's effect with the item that gave it. */
export interface Standing<E extends ManifestEffect = ManifestEffect> {
  readonly effect: E;
  readonly itemId: ItemId;
}

/** Every standing effect of a faction's finished items, of one kind, in scenario order of the items. */
export function standing<K extends ManifestEffect["kind"]>(
  scenario: Scenario,
  state: Pick<GameState, "manifest">,
  factionId: FactionId,
  kind: K
): readonly Standing<EffectOf<K>>[] {
  const done = entryOf(state, factionId).done;
  return (scenario.manifest?.items ?? []).flatMap((item) =>
    done[item.id] === undefined || done[item.id]?.bypassed === true
      ? []
      : item.effects.flatMap((effect): Standing<EffectOf<K>>[] =>
          effect.kind === kind ? [{ effect: effect as EffectOf<K>, itemId: item.id }] : []
        )
  );
}

const sign = (role: CombatRole): number => (role === "attack" ? 1 : -1);

/** Whether any of the units is one of the faction's own generals: an ally's general does not carry its item. */
function hasGeneral(scenario: Scenario, state: GameState, factionId: FactionId, unitIds: readonly UnitId[]): boolean {
  return unitIds.some((id) => state.units[id]?.factionId === factionId && isGeneralUnit(scenario, state.raised, id));
}

/**
 * Roll modifiers from a faction's finished items for one side of a battle, signed from the
 * attacker's view (a defender's +1 is -1 on the attacker's roll).
 *
 * A side counts its items once, however many allied factions stand on it: of the defending
 * factions, the one whose items help most counts and the others' are left out (`bestSide`).
 */
export function itemRollModifiers(
  scenario: Scenario,
  state: GameState,
  factionId: FactionId,
  role: CombatRole,
  territoryId: TerritoryId | undefined,
  unitIds: readonly UnitId[]
): readonly CombatModifier[] {
  const modifiers: CombatModifier[] = [];
  const add = (itemId: ItemId, roll: number): void => {
    modifiers.push({ factionId, itemId, kind: "item", role, roll: sign(role) * roll });
  };
  for (const { effect, itemId } of standing(scenario, state, factionId, "roll-modifier")) {
    if (effect.role === role) add(itemId, effect.roll);
  }
  if (role === "defence" && territoryId !== undefined) {
    for (const { effect, itemId } of standing(scenario, state, factionId, "defence-roll")) {
      if (effect.territoryIds.includes(territoryId)) add(itemId, effect.roll);
    }
  }
  if (hasGeneral(scenario, state, factionId, unitIds)) {
    for (const { effect, itemId } of standing(scenario, state, factionId, "command-bonus")) add(itemId, effect.roll);
  }
  return modifiers;
}

/** One faction's item modifiers per defending faction, reduced to the single faction whose items help the side most. */
export function bestSide(sides: readonly (readonly CombatModifier[])[]): readonly CombatModifier[] {
  let best: readonly CombatModifier[] = [];
  let bestRoll = 0;
  for (const side of sides) {
    const roll = side.reduce((sum, modifier) => sum + Math.abs(modifier.roll), 0);
    if (roll > bestRoll) {
      best = side;
      bestRoll = roll;
    }
  }
  return best;
}

/** The faction's items' bonus to the air battle roll of one aircraft type: fighters (types that fly Patrol) only. */
export function itemAirRoll(
  scenario: Scenario,
  state: Pick<GameState, "manifest">,
  factionId: FactionId,
  type: Pick<UnitTypeDefinition, "air"> | undefined
): number {
  if (type?.air?.missions.includes("patrol") !== true) return 0;
  return standing(scenario, state, factionId, "roll-modifier").reduce(
    (sum, { effect }) => sum + (effect.role === "air" ? effect.roll : 0),
    0
  );
}

/** Share of a resource the faction's items take off a Replenish. */
export function replenishDiscount(
  scenario: Scenario,
  state: Pick<GameState, "manifest">,
  factionId: FactionId
): Readonly<Partial<Record<ResourceId, number>>> {
  const discount: Partial<Record<ResourceId, number>> = {};
  for (const { effect } of standing(scenario, state, factionId, "replenish-discount"))
    discount[effect.resource] = (discount[effect.resource] ?? 0) + effect.share;
  return discount;
}

/** Extra Recruit orders a turn the faction's items give in the territory. */
export function itemRecruitSlots(
  scenario: Scenario,
  state: Pick<GameState, "control" | "manifest">,
  territoryId: TerritoryId
): number {
  const control = state.control[territoryId];
  if (control?.kind !== "controlled") return 0;
  return standing(scenario, state, control.factionId, "recruit-slots").reduce(
    (sum, { effect }) =>
      sum + (effect.territoryIds.length === 0 || effect.territoryIds.includes(territoryId) ? effect.extra : 0),
    0
  );
}

/** Whether the faction has an item that rallies its armies. */
export function itemRallies(scenario: Scenario, state: Pick<GameState, "manifest">, factionId: FactionId): boolean {
  return standing(scenario, state, factionId, "rally").length > 0;
}

/** Unit types an item of this faction unlocks: locked to it until one of those items is finished (a bypassed one counts). Other factions recruit them as before. */
export function gatedTypes(scenario: Scenario, factionId: FactionId): ReadonlySet<UnitTypeId> {
  return new Set(
    (scenario.manifest?.items ?? [])
      .filter((item) => appliesTo(item, factionId))
      .flatMap((item) =>
        item.effects.flatMap((effect) => (effect.kind === "unlocks-recruit" ? [effect.unitTypeId] : []))
      )
  );
}

/** The price after the faction's cost-modifier items: amounts first, then shares, never below 0. */
export function priceFor(
  scenario: Scenario,
  state: Pick<GameState, "manifest">,
  factionId: FactionId,
  target: "building" | "unit",
  id: string,
  base: Resources
): Resources {
  const changes = standing(scenario, state, factionId, "cost-modifier").filter(
    ({ effect }) => effect.target === target && effect.id === id
  );
  if (changes.length === 0) return base;
  const price: Record<ResourceId, number> = { ...base };
  // Amounts first, then shares. A discount never makes a price fall below 1 (a free unit is not a discount), and a share takes off at least 1.
  const floor = (id: ResourceId): number => ((base[id] ?? 0) >= 1 ? 1 : 0);
  for (const { effect } of changes)
    if (effect.amount !== undefined)
      price[effect.resource] = Math.max(floor(effect.resource), (price[effect.resource] ?? 0) - effect.amount);
  for (const { effect } of changes) {
    if (effect.share === undefined) continue;
    const before = price[effect.resource] ?? 0;
    price[effect.resource] =
      before <= 1
        ? before
        : Math.max(floor(effect.resource), Math.min(before - 1, Math.round(before * (1 - effect.share))));
  }
  return price;
}

/** What a unit type costs this faction to recruit now. */
export function recruitPrice(
  scenario: Scenario,
  state: Pick<GameState, "manifest">,
  factionId: FactionId,
  typeId: UnitTypeId
): Resources {
  // A planned order is priced before it is validated, so its type may be unknown: it costs nothing.
  const cost = scenario.index.unitTypes.get(typeId)?.recruit?.cost ?? {};
  return priceFor(scenario, state, factionId, "unit", typeId, cost);
}

/** What a building costs this faction to build now. */
export function buildingPrice(
  scenario: Scenario,
  state: Pick<GameState, "manifest">,
  factionId: FactionId,
  buildingId: BuildingId,
  base: Resources
): Resources {
  return priceFor(scenario, state, factionId, "building", buildingId, base);
}

/** The changed row of a battle result: the faction's best grade modifier of its side, and the item behind it. */
export interface GradeChange {
  readonly effect: GradeSideEffect;
  readonly factionId: FactionId;
  readonly itemId: ItemId;
}

/**
 * `battle-grade-modifier`: the result's row for one side with the faction's items applied. Of
 * several items the one that costs the side least counts. It never touches the roll, so the odds
 * shown before an attack stay true.
 */
export function changedGrade(
  scenario: Scenario,
  state: Pick<GameState, "manifest">,
  factionIds: readonly FactionId[],
  side: "attacker" | "defender",
  gradeId: string,
  row: GradeSideEffect
): GradeChange | undefined {
  let best: GradeChange | undefined;
  for (const factionId of factionIds) {
    for (const { effect, itemId } of standing(scenario, state, factionId, "battle-grade-modifier")) {
      if (effect.side !== side || effect.gradeId !== gradeId) continue;
      const changed: GradeSideEffect = {
        demoralized: effect.demoralized ?? row.demoralized,
        lossPercent: effect.lossPercent ?? row.lossPercent
      };
      const better =
        best === undefined ||
        changed.lossPercent < best.effect.lossPercent ||
        (changed.lossPercent === best.effect.lossPercent && rank(changed.demoralized) < rank(best.effect.demoralized));
      if (better) best = { effect: changed, factionId, itemId };
    }
  }
  return best === undefined ||
    (best.effect.lossPercent === row.lossPercent && best.effect.demoralized === row.demoralized)
    ? undefined
    : best;
}

const rank = (morale: GradeSideEffect["demoralized"]): number => (morale === "none" ? 0 : morale === "half" ? 1 : 2);

/** Where a `grant-units` effect lands: the first listed territory the faction controls, with the buildings the type moves to. */
export function unitPlace(
  scenario: Scenario,
  state: GameState,
  factionId: FactionId,
  effect: EffectOf<"grant-units">
): TerritoryId | undefined {
  const needs = requireUnitType(scenario, effect.unitTypeId).moveRequires?.buildingIds ?? [];
  return effect.at.find(
    (territoryId) =>
      holdsPlace(scenario, state, factionId, territoryId) &&
      needs.every((buildingId) => holdsBuildingIn(scenario, state, factionId, territoryId, buildingId))
  );
}

/**
 * Where a `grant-building` effect builds. Sites it may use are held by the faction, in the listed
 * territories, where the building may stand (the site's buildable list, the building's capital and
 * city rules). By default ONE building: in the first listed territory with such a site, in its
 * capital part if that lacks the building, else the first part (scenario order) that does. With
 * `each`, every such site that lacks it. `ready` is false when the faction has no such site, and
 * the item waits; with a site that already has the building, it is ready and gives nothing.
 */
export function buildingTargets(
  scenario: Scenario,
  state: GameState,
  factionId: FactionId,
  effect: EffectOf<"grant-building">
): { readonly ready: boolean; readonly sites: readonly SubTerritoryId[] } {
  const building = requireBuilding(scenario, effect.buildingId);
  const usable = (place: string) =>
    partsOf(scenario, state, factionId, place).filter(
      (sub) =>
        state.subTerritories[sub.id]?.holder === factionId &&
        sub.buildable.includes(effect.buildingId) &&
        (!building.capitalOnly || isCapital(scenario, sub)) &&
        (!building.cityOnly || sub.cityIds.length > 0)
    );
  const lacking = (place: string) =>
    usable(place).filter((sub) => state.subTerritories[sub.id]?.buildings.includes(effect.buildingId) !== true);
  if (effect.each === true) {
    return {
      ready: effect.at.some((place) => usable(place).length > 0),
      sites: effect.at.flatMap((place) => lacking(place).map((sub) => sub.id))
    };
  }
  const place = effect.at.find((candidate) => usable(candidate).length > 0);
  if (place === undefined) return { ready: false, sites: [] };
  const open = lacking(place);
  const site = open.find((sub) => isCapital(scenario, sub)) ?? open[0];
  return { ready: true, sites: site === undefined ? [] : [site.id] };
}

/**
 * The parts a place names, if the faction may build there. A territory counts when the faction
 * holds it (`holdsPlace`: its capital part) and names all its parts; a sub-territory or a city
 * names exactly its own part, held or not (the building stands there or nowhere).
 */
function partsOf(
  scenario: Scenario,
  state: GameState,
  factionId: FactionId,
  place: string
): readonly SubTerritoryDefinition[] {
  const sub = scenario.index.subTerritories.get(place as SubTerritoryId);
  if (sub !== undefined) return [sub];
  const city = scenario.index.cities.get(place as never);
  const own = city?.subTerritoryId === undefined ? undefined : scenario.index.subTerritories.get(city.subTerritoryId);
  if (own !== undefined) return [own];
  return holdsPlace(scenario, state, factionId, place as TerritoryId)
    ? subTerritoriesOf(scenario, place as TerritoryId)
    : [];
}

/** The territory a place in an `at` list is in: itself, or the territory of the part or city it names. */
export function territoryOfPlace(scenario: Scenario, place: string): TerritoryId {
  const sub = scenario.index.subTerritories.get(place as SubTerritoryId);
  if (sub !== undefined) return sub.territoryId;
  return scenario.index.cities.get(place as never)?.territoryId ?? (place as TerritoryId);
}

/**
 * Granted units and buildings arrive only where the faction holds the named place. The places an
 * item still needs, as conditions (empty when it can land): the same shape a locked item shows.
 */
export function placeNeeds(
  scenario: Scenario,
  state: GameState,
  factionId: FactionId,
  item: ManifestItem
): readonly ManifestCondition[] {
  return placeNeedIds(scenario, state, factionId, item).map((places) => {
    const leaves = places.map((territoryId) => ({ kind: "holds-territory", territoryId }) as const);
    const [only, ...more] = leaves;
    return only !== undefined && more.length === 0 ? only : { kind: "any-of", of: leaves };
  });
}

/** The same, as the territories each unmet grant could land in. */
export function placeNeedIds(
  scenario: Scenario,
  state: GameState,
  factionId: FactionId,
  item: ManifestItem
): readonly (readonly TerritoryId[])[] {
  return item.effects.flatMap((effect) => {
    if (effect.kind !== "grant-units" && effect.kind !== "grant-building") return [];
    const ready =
      effect.kind === "grant-units"
        ? unitPlace(scenario, state, factionId, effect) !== undefined
        : buildingTargets(scenario, state, factionId, effect).ready;
    return ready ? [] : [effect.at.map((place) => territoryOfPlace(scenario, place))];
  });
}
