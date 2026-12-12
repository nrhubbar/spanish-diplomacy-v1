import { itemOf } from "../../engine/manifest/items";
import {
  requireBuilding,
  requireFaction,
  requireResource,
  requireTerritory,
  requireUnitType
} from "../../engine/lookup";
import type {
  FactionId,
  CityId,
  ClauseType,
  ItemId,
  ManifestCondition,
  ManifestItem,
  ManifestEffect,
  ManifestLeaf,
  ManifestRefusal,
  Scenario,
  TerritoryId
} from "../../engine/types";
import { formatEither, formatNumber, type MessageKey, t } from "../../i18n";
import "../../i18n/en/manifest";
import { amountText } from "../economy/amounts";
import { listNames } from "../words/names";
import { requireGrade } from "../battle/grades";

/**
 * Manifesting in words, for the Manifest screen and the report: an item's name, what it needs and
 * what it gives. The engine says all of it with codes and ids; this is the only place the
 * sentences are written. No id ever reaches the player: an item, place or grade the data lacks is a
 * broken package, and throws.
 */

/** An item the scenario must have: one an order, an outcome or another item names. */
export function requireItem(scenario: Scenario, id: ItemId): ManifestItem {
  const item = itemOf(scenario, id);
  if (item === undefined) throw new Error(`Invariant violated: unknown item "${id}".`);
  return item;
}

/** An item's name. */
export function itemName(scenario: Scenario, id: ItemId): string {
  return requireItem(scenario, id).name;
}

function cityName(scenario: Scenario, id: CityId): string {
  const city = scenario.index.cities.get(id);
  if (city === undefined) throw new Error(`Invariant violated: unknown city "${id}".`);
  return city.name;
}

const share = (value: number): string => formatNumber(value, { style: "percent" });

const clauseKeys: Readonly<Record<ClauseType, MessageKey>> = {
  "act-for-me": "manifest.clause.actForMe",
  "give-item": "manifest.clause.giveItem",
  "hand-ground": "manifest.clause.handGround",
  "joint-attack": "manifest.clause.jointAttack",
  "leave-pact": "manifest.clause.leavePact",
  "non-aggression": "manifest.clause.nonAggression",
  "open-books": "manifest.clause.openBooks",
  passage: "manifest.clause.passage",
  subsidy: "manifest.clause.subsidy",
  "trade-agreement": "manifest.clause.trade",
  transfer: "manifest.clause.transfer"
};

/** A clause type as a short noun: "non-aggression", "a subsidy". */
export function clauseNoun(clause: ClauseType): string {
  return t(clauseKeys[clause]);
}

/** Territories by name, as one list: "Madrid, Aragón and Valencia". */
export function placesText(scenario: Scenario, ids: readonly TerritoryId[]): string {
  return listNames(ids.map((id) => requireTerritory(scenario, id).name));
}

/** One leaf condition as what the player must have: "Barracks", "you hold Madrid", "turn 4 or later". */
function leafText(scenario: Scenario, leaf: ManifestLeaf, factionId?: FactionId): string {
  switch (leaf.kind) {
    case "item-done":
      return t("manifest.need.itemDone", { item: itemName(scenario, leaf.itemId) });
    case "item-excluded":
      return t("manifest.need.itemClosed", { item: itemName(scenario, leaf.itemId) });
    case "unlocked":
      return t("manifest.need.unlocked", { type: requireUnitType(scenario, leaf.unitTypeId).name });
    case "holds-territory":
      return t("manifest.need.holdsTerritory", { territory: requireTerritory(scenario, leaf.territoryId).name });
    case "holds-city":
      return t("manifest.need.holdsCity", { city: cityName(scenario, leaf.cityId) });
    case "holds-airfield":
      return leaf.territoryId === undefined
        ? t("manifest.need.holdsAirfield")
        : t("manifest.need.holdsAirfieldIn", { territory: requireTerritory(scenario, leaf.territoryId).name });
    case "has-building":
      return leaf.territoryId === undefined
        ? t("manifest.need.hasBuilding", { building: requireBuilding(scenario, leaf.buildingId).name })
        : t("manifest.need.hasBuildingIn", {
            building: requireBuilding(scenario, leaf.buildingId).name,
            territory: requireTerritory(scenario, leaf.territoryId).name
          });
    case "turn-at-least":
      return t("manifest.need.turnAtLeast", { turn: leaf.turn });
    case "turn-at-most":
      return t("manifest.need.turnAtMost", { turn: leaf.turn });
    case "enemy-next-to-seat":
      return factionId === undefined
        ? t("manifest.need.enemyNextYou")
        : t("manifest.need.enemyNext", { faction: requireFaction(scenario, factionId).name });
    case "holds-count":
      if (leaf.of === undefined) return t("manifest.need.holdsCount", { count: leaf.count });
      return leaf.count >= leaf.of.length
        ? t("manifest.need.holdsTerritory", { territory: placesText(scenario, leaf.of) })
        : t("manifest.need.holdsCountOf", { count: leaf.count, places: placesText(scenario, leaf.of) });
    case "side-holds-at-most": {
      const side = requireFaction(scenario, leaf.faction).name;
      return leaf.of === undefined
        ? t("manifest.need.sideAtMost", { count: leaf.count, side })
        : t("manifest.need.sideAtMostOf", { count: leaf.count, places: placesText(scenario, leaf.of), side });
    }
    case "side-alive":
      return leaf.faction === undefined
        ? t("manifest.need.selfAlive")
        : t("manifest.need.sideAlive", { side: requireFaction(scenario, leaf.faction).name });
    case "side-gone":
      return t("manifest.need.sideGone", { side: requireFaction(scenario, leaf.faction).name });
    case "treaty-in-force":
      return t("manifest.need.treaty", {
        clause: clauseNoun(leaf.clause),
        side: requireFaction(scenario, leaf.with).name
      });
    case "trust-at-least":
      return t("manifest.need.trust", { side: requireFaction(scenario, leaf.with).name, value: leaf.value });
  }
}

/** One condition: a leaf, or "A or B" for an any-of. */
export function conditionText(scenario: Scenario, condition: ManifestCondition, factionId?: FactionId): string {
  return condition.kind === "any-of"
    ? t("manifest.need.anyOf", {
        options: formatEither(condition.of.map((leaf) => leafText(scenario, leaf, factionId)))
      })
    : leafText(scenario, condition, factionId);
}

/** Several conditions as one list: "Barracks, and you hold Madrid". */
export function conditionsText(
  scenario: Scenario,
  conditions: readonly ManifestCondition[],
  factionId?: FactionId
): string {
  return listNames(conditions.map((condition) => conditionText(scenario, condition, factionId)));
}

/** A place's name: a territory, or the district or city an item names exactly. */
function placeName(scenario: Scenario, id: string): string {
  const place =
    scenario.index.territories.get(id as never) ??
    scenario.index.subTerritories.get(id as never) ??
    scenario.index.cities.get(id as never);
  if (place === undefined) throw new Error(`Invariant violated: unknown place "${id}".`);
  return place.name;
}
const territoryNames = (scenario: Scenario, ids: readonly string[]): string =>
  listNames(ids.map((id) => placeName(scenario, id)));

/** What one effect gives, in a few words. */
export function effectText(scenario: Scenario, effect: ManifestEffect): string {
  switch (effect.kind) {
    case "roll-modifier":
      return t(
        effect.role === "attack"
          ? "manifest.gives.rollAttack"
          : effect.role === "air"
            ? "manifest.gives.rollAir"
            : "manifest.gives.rollDefence",
        { roll: effect.roll > 0 ? `+${String(effect.roll)}` : String(effect.roll) }
      );
    case "defence-roll":
      return t("manifest.gives.defenceIn", {
        places: territoryNames(scenario, effect.territoryIds),
        roll: effect.roll
      });
    case "command-bonus":
      return t("manifest.gives.command", { roll: effect.roll });
    case "rally":
      return t("manifest.gives.rally");
    case "replenish-discount":
      return t("manifest.gives.replenish", {
        resource: requireResource(scenario, effect.resource).name,
        share: share(effect.share)
      });
    case "recruit-slots":
      return effect.territoryIds.length === 0
        ? t("manifest.gives.recruitSlots", { count: effect.extra })
        : t("manifest.gives.recruitSlotsIn", {
            count: effect.extra,
            places: territoryNames(scenario, effect.territoryIds)
          });
    case "grant-units":
      return t("manifest.gives.units", {
        count: effect.count,
        places: territoryNames(scenario, effect.at),
        type: requireUnitType(scenario, effect.unitTypeId).name
      });
    case "grant-stock":
      return t("manifest.gives.stock", { amount: amountText(scenario, effect.amount, " and ") });
    case "grant-building":
      return t(
        effect.each === true
          ? "manifest.gives.buildingEach"
          : effect.at.length > 1
            ? "manifest.gives.buildingFirst"
            : "manifest.gives.building",
        { building: requireBuilding(scenario, effect.buildingId).name, places: territoryNames(scenario, effect.at) }
      );
    case "unlocks-recruit":
      return t("manifest.gives.unlocks", { type: requireUnitType(scenario, effect.unitTypeId).name });
    case "cost-modifier": {
      const target =
        effect.target === "unit"
          ? requireUnitType(scenario, effect.id as never).name
          : requireBuilding(scenario, effect.id as never).name;
      const resource = requireResource(scenario, effect.resource).name;
      return effect.amount === undefined
        ? t("manifest.gives.costShare", { resource, share: share(effect.share ?? 0), target })
        : t("manifest.gives.costDown", { amount: `${String(effect.amount)} ${resource}`, target });
    }
    case "battle-grade-modifier": {
      const grade = requireGrade(scenario, effect.gradeId).name;
      const side = t(effect.side === "attacker" ? "manifest.gives.sideAttack" : "manifest.gives.sideDefend");
      if (effect.lossPercent !== undefined)
        return t("manifest.gives.gradeLoss", { grade, percent: `${String(effect.lossPercent)}%`, side });
      const morale =
        effect.demoralized === "none"
          ? "manifest.gives.moraleNone"
          : effect.demoralized === "half"
            ? "manifest.gives.moraleHalf"
            : "manifest.gives.moraleAll";
      return t("manifest.gives.gradeMorale", { grade, morale: t(morale), side });
    }
    case "trust-change":
      return t(effect.amount > 0 ? "manifest.gives.trustUp" : "manifest.gives.trustDown", {
        points: Math.abs(effect.amount),
        side: requireFaction(scenario, effect.factionId).name
      });
    case "later-cost":
      return t("manifest.gives.laterCost", {
        amount: amountText(scenario, effect.resources, " and "),
        turns: effect.turns
      });
  }
}

/** What an item gives, one phrase per effect. */
export function effectsText(scenario: Scenario, effects: readonly ManifestEffect[]): readonly string[] {
  return effects.map((effect) => effectText(scenario, effect));
}

/** Why a Manifest order is refused, as a sentence. */
export function manifestRefusalText(scenario: Scenario, refusal: ManifestRefusal, factionId?: FactionId): string {
  switch (refusal.code) {
    case "manifest-unavailable":
      return t("manifest.refusal.unavailable");
    case "manifest-unknown-item":
      return t("manifest.refusal.unknownItem");
    case "manifest-not-for-faction":
      return t("manifest.refusal.notForFaction");
    case "manifest-no-such-slot":
      return t("manifest.refusal.noSuchSlot", { slots: refusal.slots });
    case "manifest-already-done":
      return t("manifest.refusal.alreadyDone");
    case "manifest-already-active":
      return t("manifest.refusal.alreadyActive");
    case "manifest-in-other-slot":
      return t("manifest.refusal.inOtherSlot");
    case "manifest-rules-out":
      return t("manifest.refusal.rulesOut", { items: listNames(refusal.by.map((id) => itemName(scenario, id))) });
    case "manifest-slot-used":
      return t("manifest.refusal.slotUsed");
    case "manifest-unlock-needed":
      return t("manifest.refusal.unlockNeeded", { type: requireUnitType(scenario, refusal.unitTypeId).name });
    case "manifest-closed":
      return t("manifest.refusal.closed", { items: listNames(refusal.by.map((id) => itemName(scenario, id))) });
    case "manifest-taken":
      return t("manifest.refusal.taken", { side: requireFaction(scenario, refusal.by).name });
    case "manifest-locked":
      return t("manifest.refusal.locked", { conditions: conditionsText(scenario, refusal.unmet, factionId) });
    case "manifest-short":
      return t("manifest.refusal.short", {
        resources: listNames(refusal.short.map((entry) => requireResource(scenario, entry.resourceId).name))
      });
  }
}
