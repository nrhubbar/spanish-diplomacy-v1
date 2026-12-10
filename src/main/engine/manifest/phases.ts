import { pick, dieFaces } from "../dice";
import { demoralizedThisTurn } from "../d20/morale";
import { adjustTreasury, subtractResources } from "../resources";
import { draftState, type Phase, type TurnDraft } from "../phases/draft";
import { nextRaisedSerial, raisedRecord } from "../recruitment/unitIds";
import type {
  FactionId,
  FactionManifest,
  ItemId,
  ManifestItem,
  ManifestState,
  ManifestTurnOutcome,
  Resources,
  Scenario,
  SubTerritoryId,
  SubTerritoryState,
  UnitId,
  UnitState
} from "../types";
import { sumResources } from "../economy/resources";
import { conditionMet } from "./conditions";
import { buildingTargets, itemRallies, placeNeedIds, standing, unitPlace } from "./effects";
import { appliesTo, entryOf, itemOf, itemsOf } from "./items";
import { slotCount } from "./slots";
import { isWorkedOn, manifestRefusal, priceToStart } from "./status";

/**
 * The Manifest parts of the turn:
 * - Reveal: each valid Manifest order is paid and puts its item in its slot, pausing what the slot
 *   worked on. Orders pay in submission order against the running treasury.
 * - Morale: an item that rallies recovers the faction's armies that began the turn demoralized.
 * - Training: slots the faction lost close; each active item gains a turn; finished items are
 *   settled (contested items go to the first, a tie to a seeded roll), apply their effects and
 *   free their slot; items the map already gives count as done.
 * They run after the rule modules' own parts of the step, on the draft those left.
 */

const withEntry = (manifest: ManifestState, factionId: FactionId, entry: FactionManifest): ManifestState => ({
  ...manifest,
  factions: { ...manifest.factions, [factionId]: entry }
});

const without = <V>(record: Readonly<Record<string, V>>, key: string): Record<string, V> =>
  Object.fromEntries(Object.entries(record).filter(([id]) => id !== key));

/** Step 1: pays for and starts the turn's Manifest orders. */
export const manifestReveal: Phase = (draft) => {
  const { scenario, start, submissions } = draft.input;
  const first = draft.areaState.manifest;
  if (first === undefined) return draft;
  const rejected = new Set(draft.orders.rejected.map((outcome) => outcome.order));
  let manifest = first;
  let { treasuries } = draft.areaState;
  const events: ManifestTurnOutcome[] = [];
  for (const submission of submissions) {
    for (const order of submission.orders) {
      if (order.kind !== "manifest" || rejected.has(order)) continue;
      const item = itemOf(scenario, order.itemId);
      const refusal = manifestRefusal(scenario, { ...start, manifest, treasuries }, order);
      if (refusal !== undefined) {
        events.push({ kind: "manifest-refused", order, refusal });
        continue;
      }
      if (item === undefined) continue;
      const entry = entryOf({ manifest }, order.factionId);
      const paid = priceToStart({ ...start, manifest }, order.factionId, item);
      const paused = entry.slots[order.slot] ?? undefined;
      treasuries = adjustTreasury(treasuries, order.factionId, subtractResources({}, paid));
      manifest = withEntry(manifest, order.factionId, {
        ...entry,
        progress: { ...entry.progress, [item.id]: entry.progress[item.id] ?? 0 },
        slots: entry.slots.map((held, slot) => (slot === order.slot ? item.id : held))
      });
      events.push({
        factionId: order.factionId,
        itemId: item.id,
        kind: "manifest-started",
        paid,
        ...(paused === undefined ? {} : { pausedItemId: paused }),
        slot: order.slot
      });
    }
  }
  return events.length === 0
    ? draft
    : { ...draft, events: [...draft.events, ...events], areaState: { ...draft.areaState, manifest, treasuries } };
};

/** Step 9: an item that rallies recovers the armies that began the turn demoralized and were not demoralized again by it. */
export const manifestMorale: Phase = (draft) => {
  const { scenario, start } = draft.input;
  if (draft.areaState.manifest === undefined) return draft;
  const fresh = demoralizedThisTurn(draft);
  const armies = { ...draft.armies };
  const events: ManifestTurnOutcome[] = [];
  for (const faction of scenario.factions) {
    const rally = standing(scenario, draft.areaState, faction.id, "rally")[0];
    if (rally === undefined || !itemRallies(scenario, draft.areaState, faction.id)) continue;
    const recovered = Object.values(armies)
      .filter(
        (unit) =>
          unit.factionId === faction.id &&
          unit.morale.demoralized &&
          start.units[unit.id]?.morale.demoralized === true &&
          !fresh.has(unit.id)
      )
      .sort((a, b) => (a.id < b.id ? -1 : 1));
    if (recovered.length === 0) continue;
    for (const unit of recovered) armies[unit.id] = { ...unit, morale: { demoralized: false, quietTurns: 0 } };
    events.push({
      factionId: faction.id,
      itemId: rally.itemId,
      kind: "manifest-rallied",
      unitIds: recovered.map((unit) => unit.id)
    });
  }
  return events.length === 0 ? draft : { ...draft, armies, events: [...draft.events, ...events] };
};

/** One finished item waiting to be settled. */
interface Finishing {
  readonly factionId: FactionId;
  readonly item: ManifestItem;
}

/** Step 10: progress, completion, contested items, effects, bypass. */
export const manifestTraining: Phase = (draft) => {
  const { scenario } = draft.input;
  const first = draft.areaState.manifest;
  if (first === undefined) return draft;
  const view = draftState(draft);
  let manifest = first;
  let { treasuries } = draft.areaState;
  const events: ManifestTurnOutcome[] = [];
  const finishing: Finishing[] = [];

  for (const faction of scenario.factions) {
    const slots = slotCount(scenario, view, faction.id);
    let entry = entryOf({ manifest }, faction.id);
    // A slot whose building was lost: its item pauses with its progress kept.
    entry = {
      ...entry,
      slots: entry.slots.map((held, slot) => {
        if (held === null || slot < slots) return held;
        events.push({ factionId: faction.id, itemId: held, kind: "manifest-slot-lost" });
        return null;
      })
    };
    const progress: Record<ItemId, number> = { ...entry.progress };
    for (const itemId of entry.slots) {
      const item = itemId === null ? undefined : itemOf(scenario, itemId);
      // An item an earlier finish has closed gains nothing; the sweep below pays it back.
      if (item === undefined || item.excludedBy.some((excluder) => entry.done[excluder] !== undefined)) continue;
      const next = (progress[item.id] ?? 0) + 1;
      const needs = next >= item.turns ? placeNeedIds(scenario, view, faction.id, item) : [];
      if (next < item.turns) {
        progress[item.id] = next;
        events.push({
          factionId: faction.id,
          itemId: item.id,
          kind: "manifest-progressed",
          progress: next,
          turns: item.turns
        });
      } else if (needs.length > 0) {
        progress[item.id] = item.turns - 1;
        events.push({ factionId: faction.id, itemId: item.id, kind: "manifest-waiting", territoryIds: needs.flat() });
      } else {
        progress[item.id] = next;
        finishing.push({ factionId: faction.id, item });
      }
    }
    manifest = withEntry(manifest, faction.id, { ...entry, progress });
  }

  // Settle what finished: by item, in scenario order of the items.
  const doneNow: Finishing[] = [];
  for (const [position, item] of itemsOf(scenario).entries()) {
    const contenders = finishing.filter((entry) => entry.item.id === item.id).map((entry) => entry.factionId);
    if (contenders.length === 0) continue;
    let winners = contenders;
    if (item.kind === "contested") {
      const [only] = contenders;
      const winner =
        contenders.length === 1 && only !== undefined ? only : decide(draft, position, contenders, events, item.id);
      winners = [winner];
      manifest = { ...manifest, held: { ...manifest.held, [item.id]: winner } };
      // Everyone else working on it loses it, and is paid back.
      for (const faction of scenario.factions) {
        const entry = entryOf({ manifest }, faction.id);
        if (faction.id === winner || entry.progress[item.id] === undefined) continue;
        treasuries = adjustTreasury(treasuries, faction.id, item.cost);
        manifest = withEntry(manifest, faction.id, release(entry, item.id));
        events.push({
          factionId: faction.id,
          itemId: item.id,
          kind: "manifest-lost",
          refund: item.cost,
          winnerFactionId: winner
        });
      }
    }
    for (const factionId of winners) doneNow.push({ factionId, item });
  }

  let state = draft;
  for (const { factionId, item } of doneNow) {
    const entry = entryOf({ manifest }, factionId);
    // Two items that rule each other out cannot both land: the first in scenario order does, the other is closed below.
    if (item.excludedBy.some((excluder) => entry.done[excluder] !== undefined)) continue;
    const count = (entry.done[item.id]?.count ?? 0) + 1;
    manifest = withEntry(manifest, factionId, {
      ...release(entry, item.id),
      done: { ...entry.done, [item.id]: { count, turn: draft.input.start.turnNumber } }
    });
    events.push({ factionId, itemId: item.id, kind: "manifest-completed" });
    state = give(applyManifest(state, manifest, treasuries), factionId, item, indexOfItem(scenario, item.id), events);
    treasuries = state.areaState.treasuries;
  }

  // Bypass: what the map already gives counts as done, with nothing given.
  const after = applyManifest(state, manifest, treasuries);
  const viewAfter = draftState(after);
  for (const faction of scenario.factions) {
    for (const item of itemsOf(scenario)) {
      const entry = entryOf({ manifest }, faction.id);
      if (
        item.bypass.length === 0 ||
        !appliesTo(item, faction.id) ||
        entry.done[item.id] !== undefined ||
        entry.progress[item.id] !== undefined
      )
        continue;
      // Not while an item that rules it out is done or under way: both would land.
      if (item.excludedBy.some((excluder) => entry.done[excluder] !== undefined || isWorkedOn(entry, excluder)))
        continue;
      if (!item.bypass.every((condition) => conditionMet(scenario, viewAfter, faction.id, condition))) continue;
      manifest = withEntry(manifest, faction.id, {
        ...entry,
        done: { ...entry.done, [item.id]: { bypassed: true, count: 1, turn: draft.input.start.turnNumber } }
      });
      events.push({ bypassed: true, factionId: faction.id, itemId: item.id, kind: "manifest-completed" });
    }
  }
  // Items closed by what just finished or was bypassed: progress made is paid back.
  for (const faction of scenario.factions) {
    const entry = entryOf({ manifest }, faction.id);
    for (const itemId of Object.keys(entry.progress) as ItemId[]) {
      const item = itemOf(scenario, itemId);
      if (item === undefined) continue;
      const by = item.excludedBy.filter((excluder) => entry.done[excluder] !== undefined);
      if (by.length === 0) continue;
      treasuries = adjustTreasury(treasuries, faction.id, item.cost);
      manifest = withEntry(manifest, faction.id, release(entryOf({ manifest }, faction.id), item.id));
      events.push({ by, factionId: faction.id, itemId, kind: "manifest-closed", refund: item.cost });
    }
  }

  return { ...after, events: [...after.events, ...events], areaState: { ...after.areaState, manifest, treasuries } };
};

const indexOfItem = (scenario: Scenario, id: ItemId): number => itemsOf(scenario).findIndex((item) => item.id === id);

/** The entry with an item taken out of its slot and its progress forgotten. */
function release(entry: FactionManifest, itemId: ItemId): FactionManifest {
  return {
    ...entry,
    progress: without(entry.progress, itemId),
    slots: entry.slots.map((held) => (held === itemId ? null : held))
  };
}

/** The draft with the running manifest and treasuries written back. */
function applyManifest(
  draft: TurnDraft,
  manifest: ManifestState,
  treasuries: TurnDraft["areaState"]["treasuries"]
): TurnDraft {
  return { ...draft, areaState: { ...draft.areaState, manifest, treasuries } };
}

/** A tied contested item: each contender rolls a d20 from the item's seeded stream, the high roll holds it, tied rolls roll again. */
function decide(
  draft: TurnDraft,
  itemIndexOf: number,
  contenders: readonly FactionId[],
  events: ManifestTurnOutcome[],
  itemId: ItemId
): FactionId {
  const random = draft.input.streams("manifest", itemIndexOf);
  let candidates = contenders;
  for (;;) {
    const rolls = candidates.map((factionId) => ({ die: pick(random, dieFaces), factionId }));
    const top = Math.max(...rolls.map((roll) => roll.die));
    const leaders = rolls.filter((roll) => roll.die === top);
    const [only] = leaders;
    if (leaders.length === 1 && only !== undefined) {
      events.push({ itemId, kind: "manifest-tie", rolls, winnerFactionId: only.factionId });
      return only.factionId;
    }
    candidates = leaders.map((roll) => roll.factionId);
  }
}

/** What a finished item hands over now: stock, units (after an aid roll), buildings. */
function give(
  draft: TurnDraft,
  factionId: FactionId,
  item: ManifestItem,
  index: number,
  events: ManifestTurnOutcome[]
): TurnDraft {
  const { scenario } = draft.input;
  const view = draftState(draft);
  let treasuries = draft.areaState.treasuries;
  const armies: Record<UnitId, UnitState> = { ...draft.armies };
  const raised = { ...draft.areaState.raised };
  const sites: Record<SubTerritoryId, SubTerritoryState> = { ...draft.areaState.subTerritories };
  let stock: Resources = {};
  const unitIds: UnitId[] = [];
  const buildings: { buildingId: string; subTerritoryId: SubTerritoryId }[] = [];
  let territoryId;
  let change = 0;
  if (item.aid !== undefined) {
    const die = pick(
      draft.input.streams(
        "manifest",
        itemsOf(scenario).length +
          index * scenario.factions.length +
          scenario.factions.findIndex((faction) => faction.id === factionId)
      ),
      dieFaces
    );
    change = item.aid.table.find((band) => die <= band.upTo)?.change ?? 0;
    events.push({ change, die, factionId, itemId: item.id, kind: "manifest-aid" });
  }
  for (const effect of item.effects) {
    if (effect.kind === "grant-stock") {
      treasuries = adjustTreasury(treasuries, factionId, effect.amount);
      stock = sumResources(stock, effect.amount);
    } else if (effect.kind === "grant-units") {
      const place = unitPlace(scenario, view, factionId, effect);
      if (place === undefined) continue;
      territoryId = place;
      for (let n = 0; n < Math.max(0, effect.count + change); n += 1) {
        const definition = raisedRecord(
          scenario,
          factionId,
          effect.unitTypeId,
          nextRaisedSerial(raised, factionId, effect.unitTypeId)
        );
        if (definition === undefined) continue;
        const { id } = definition;
        raised[id] = definition;
        armies[id] = {
          factionId,
          fatigue: 0,
          id,
          morale: { demoralized: false, quietTurns: 0 },
          strength: definition.fullStrength,
          territoryId: place
        };
        unitIds.push(id);
      }
    } else if (effect.kind === "grant-building") {
      for (const id of buildingTargets(scenario, view, factionId, effect).sites) {
        const site = sites[id];
        if (site === undefined || site.buildings.includes(effect.buildingId)) continue;
        sites[id] = { ...site, buildings: [...site.buildings, effect.buildingId] };
        buildings.push({ buildingId: effect.buildingId, subTerritoryId: id });
      }
    }
  }
  if (unitIds.length > 0 || buildings.length > 0 || Object.keys(stock).length > 0) {
    events.push({
      buildings,
      factionId,
      itemId: item.id,
      kind: "manifest-granted",
      stock,
      ...(territoryId === undefined ? {} : { territoryId }),
      unitIds
    });
  }
  return { ...draft, armies, areaState: { ...draft.areaState, raised, subTerritories: sites, treasuries } };
}
