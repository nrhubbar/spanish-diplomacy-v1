import { compareIds, removeArmies, replaceArmies } from "../board";
import { isSeaZone, neighborsOf, subTerritoriesOf } from "../lookup";
import { connectionBetween } from "../movement/network";
import { isShip, shipPort } from "../movement/voyage";
import type { Phase } from "../phases/draft";
import type { FactionId, Scenario, SubTerritoryId, SystemOutcome, TerritoryId, UnitId, UnitState } from "../types";

/**
 * Step 8, once the ground has changed hands: a ship in a coastal territory where its side (or a
 * side granting it Military Access) no longer holds a port leaves it.
 *
 * - When the port it lay in was taken this turn (its district changed hands), the ship is lost
 *   with it.
 * - When only the leave to use it ended (the Military Access lapsed, the port still in its
 *   holder's hands), the ship puts to sea: into the zone off that port, else the first zone off
 *   the territory. With no zone there, it is lost.
 */
export const sinkShipsInLostPorts: Phase = (draft) => {
  const { scenario, start } = draft.input;
  const raised = draft.areaState.raised;
  const diplomacy = draft.areaState.diplomacy ?? start.diplomacy;
  const board = {
    ...(diplomacy === undefined ? {} : { diplomacy }),
    subTerritories: draft.areaState.subTerritories,
    turnNumber: start.turnNumber
  };
  const lost = new Map<string, { factionId: FactionId; territoryId: TerritoryId; unitIds: UnitId[] }>();
  const sailed = new Map<string, { factionId: FactionId; from: TerritoryId; to: TerritoryId; unitIds: UnitId[] }>();
  const moved: UnitState[] = [];
  for (const unit of Object.values(draft.armies).sort((left, right) => compareIds(left.id, right.id))) {
    if (isSeaZone(scenario, unit.territoryId) || !isShip(scenario, raised, unit.id)) continue;
    if (shipPort(scenario, board, unit.factionId, unit.territoryId) !== undefined) continue;
    // Taken: a port district there changed hands this turn (or none is left). Otherwise only the leave ended.
    const now = draft.areaState.subTerritories;
    const ports = subTerritoriesOf(scenario, unit.territoryId)
      .map((sub) => sub.id)
      .filter((id) => (now[id]?.port ?? 0) > 0);
    const taken = ports.length === 0 || ports.some((id) => start.subTerritories[id]?.holder !== now[id]?.holder);
    const zone = taken ? undefined : offshore(scenario, unit.territoryId, ports);
    if (zone === undefined) {
      const key = `${unit.factionId}|${unit.territoryId}`;
      const entry = lost.get(key) ?? { factionId: unit.factionId, territoryId: unit.territoryId, unitIds: [] };
      entry.unitIds.push(unit.id);
      lost.set(key, entry);
      continue;
    }
    moved.push({ ...unit, territoryId: zone });
    const key = `${unit.factionId}|${unit.territoryId}`;
    const entry = sailed.get(key) ?? { factionId: unit.factionId, from: unit.territoryId, to: zone, unitIds: [] };
    entry.unitIds.push(unit.id);
    sailed.set(key, entry);
  }
  if (lost.size === 0 && sailed.size === 0) return draft;
  const sunk = [...lost.values()].map((entry): SystemOutcome => ({ kind: "ships-lost", ...entry }));
  const out = [...sailed.values()].map((entry): SystemOutcome => ({ kind: "ships-put-to-sea", ...entry }));
  return {
    ...draft,
    armies: removeArmies(
      replaceArmies(draft.armies, moved),
      [...lost.values()].flatMap((entry) => entry.unitIds)
    ),
    events: [...draft.events, ...sunk, ...out]
  };
};

/** The zone off the ports: one whose connection lands at a port district, else the first zone off the territory. */
function offshore(
  scenario: Scenario,
  territoryId: TerritoryId,
  ports: readonly SubTerritoryId[]
): TerritoryId | undefined {
  const zones = neighborsOf(scenario, territoryId)
    .map((neighbor) => neighbor.territoryId)
    .filter((id) => isSeaZone(scenario, id))
    .sort(compareIds);
  return (
    zones.find((id) => ports.some((port) => connectionBetween(scenario, territoryId, id, "sea")?.coast === port)) ??
    zones[0]
  );
}
