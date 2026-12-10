import { compareIds, replaceArmies } from "../board";
import type { PendingBattle } from "../d20/battle";
import type { Phase, TurnDraft } from "../phases/draft";
import type { Scenario, SystemOutcome, TerritoryId, UnitId, UnitState } from "../types";
import { findTypeOfUnit, unitKind } from "../units/lookup";
import { isAirbaseFor, territoriesWithin } from "./pieces";
import { airScratch } from "./scratch";

/**
 * Step 9, after the dice module's morale part: the turn's air is told, then the aircraft land.
 * 1. Each air battle fought, then each Air Support flight with the battle it joined and whether it counted.
 * 2. Aircraft come back to their bases, but for those shot down in an air battle. One whose
 *    territory is no longer an airbase of its faction rebases to the nearest airbase of its
 *    faction within range, or is lost.
 */
export const landAircraft: Phase = (draft) => {
  const fought = [...draft.front.battles, ...draft.standing];
  const told = [...airBattleEvents(fought), ...supportEvents(draft, fought)];
  const shotDown = new Set(
    fought.flatMap(({ battle: { air } }) => (air?.result === undefined ? [] : air.aircraftLost))
  );
  const landed = returnAircraft(draft, shotDown);
  return {
    ...draft,
    armies: replaceArmies(draft.armies, landed.restored),
    events: [...draft.events, ...told, ...landed.events],
    scratch: { ...draft.scratch, air: { ...airScratch(draft), aside: {} } }
  };
};

function airBattleEvents(fought: readonly PendingBattle[]): SystemOutcome[] {
  return fought.flatMap(({ battle: { air, index }, site }): SystemOutcome[] =>
    air?.result === undefined
      ? []
      : [
          {
            aircraftLost: air.aircraftLost,
            battleIndex: index,
            input: air.input,
            kind: "air-battle",
            result: air.result,
            support: air.support,
            territoryId: site.territoryId
          }
        ]
  );
}

function supportEvents(draft: TurnDraft, fought: readonly PendingBattle[]): SystemOutcome[] {
  const events: SystemOutcome[] = [];
  for (const order of airScratch(draft).support) {
    if (order.mission.kind !== "support") continue;
    const territoryId = order.mission.territoryId;
    const battle = fought.find(
      (pending) =>
        pending.site.territoryId === territoryId &&
        (pending.battle.engagement.attackerFactionId === order.factionId ||
          pending.battle.engagement.defenders.some((combatant) => combatant.unit.factionId === order.factionId))
    );
    if (battle === undefined) {
      events.push({ kind: "air-support", order, territoryId });
      continue;
    }
    const support = battle.battle.air?.support;
    const applied =
      support !== undefined && [...support.attacker.unitIds, ...support.defender.unitIds].includes(order.unitId);
    events.push({ applied, battleIndex: battle.battle.index, kind: "air-support", order, territoryId });
  }
  return events;
}

/** The aircraft set aside at step 1, back on the board; one shot down in an air battle does not come back, like a raider lost at step 2. */
function returnAircraft(
  draft: TurnDraft,
  shotDown: ReadonlySet<UnitId>
): { readonly events: readonly SystemOutcome[]; readonly restored: readonly UnitState[] } {
  const { scenario, start } = draft.input;
  const state = { control: draft.control.control, subTerritories: draft.areaState.subTerritories };
  const events: SystemOutcome[] = [];
  const restored: UnitState[] = [];
  const aside = Object.values(airScratch(draft).aside)
    .filter((unit) => !shotDown.has(unit.id) && unitKind(scenario, start.raised, unit.id) === "air")
    .sort((a, b) => compareIds(a.id, b.id));
  for (const unit of aside) {
    // An aircraft rebases whenever its territory is no longer an airbase for its faction:
    // the airfield destroyed by a raid, its sub-territory lost, or the whole territory taken.
    if (isAirbaseFor(scenario, state, unit.territoryId, unit.factionId)) {
      restored.push(unit);
      continue;
    }
    const range = findTypeOfUnit(scenario, start.raised, unit.id)?.air?.range ?? 0;
    const base = [...territoriesWithin(scenario, unit.territoryId, range)]
      .filter(([id]) => isAirbaseFor(scenario, state, id, unit.factionId))
      .sort((a, b) => a[1] - b[1] || territoryOrder(scenario, a[0]) - territoryOrder(scenario, b[0]))[0]?.[0];
    const moved = { factionId: unit.factionId, from: unit.territoryId, unitId: unit.id };
    if (base === undefined) {
      events.push({ ...moved, kind: "aircraft-lost" });
    } else {
      restored.push({ ...unit, territoryId: base });
      events.push({ ...moved, kind: "aircraft-rebased", to: base });
    }
  }
  return { events, restored };
}

function territoryOrder(scenario: Scenario, id: TerritoryId): number {
  return scenario.territories.findIndex((territory) => territory.id === id);
}

/** Step 11, after the economy's income: this turn's raid cuts and recon reveals have done their work. */
export const expireAirEffects: Phase = (draft) => {
  const turn = draft.input.start.turnNumber;
  return {
    ...draft,
    areaState: {
      ...draft.areaState,
      raidCuts: draft.areaState.raidCuts.filter((cut) => cut.turnNumber > turn),
      reveals: draft.areaState.reveals.filter((reveal) => reveal.untilTurn > turn)
    }
  };
};
