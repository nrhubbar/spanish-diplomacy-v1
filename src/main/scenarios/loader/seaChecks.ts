import type { ScenarioDocument } from "../schema/scenarioSchema";
import { idSet, type Issues } from "./issues";

/**
 * Sea zones, ships and the buildings that need a port. A zone shares the territories' ids; its
 * connections are sea connections that name no entry pair, and a connection to a coastal territory
 * may name the sub-territory it touches there (`coast`). Ships carry their speed. Sea zones need the
 * `allowance` movement module, which moves armies and ships along routes, and `movement.armyAtSea`.
 */
export function checkSea(document: ScenarioDocument, issues: Issues): void {
  issues.unique("seaZones", document.seaZones);
  const territories = idSet(document.territories);
  const zones = idSet(document.seaZones);
  const subTerritories = new Map(document.subTerritories.map((sub) => [sub.id, sub]));
  const sources = idSet(document.sources);
  document.seaZones.forEach((zone, index) => {
    if (territories.has(zone.id)) issues.add(`seaZones[${index}]: "${zone.id}" is also a territory's id (L2)`);
    issues.cited(`seaZones[${index}]`, zone, sources);
  });
  if (zones.size > 0 && document.rules.movement !== "allowance")
    issues.add(`seaZones: need the "allowance" movement module (L15)`);
  if (zones.size > 0 && document.movement?.armyAtSea === undefined)
    issues.add(`movement.armyAtSea: a scenario with sea zones says how many zones an army at sea crosses a turn`);
  document.connections.forEach((connection, index) => {
    const path = `connections[${index}]`;
    const [a, b] = connection.between;
    const atSea = zones.has(a) || zones.has(b);
    if (!atSea) {
      if (connection.coast !== undefined) issues.add(`${path}.coast: only a connection to a sea zone names a coast`);
      return;
    }
    if (connection.kind !== "sea") issues.add(`${path}: a connection to a sea zone is a sea connection`);
    if (connection.entry !== undefined) issues.add(`${path}.entry: a connection to a sea zone names a coast instead`);
    const land = zones.has(a) ? (zones.has(b) ? undefined : b) : a;
    if (connection.coast === undefined) return;
    const coast = subTerritories.get(connection.coast);
    if (land === undefined) issues.add(`${path}.coast: two sea zones have no coast between them`);
    else if (coast === undefined) issues.ref(`${path}.coast`, connection.coast, subTerritories, "sub-territory");
    else if (coast.territoryId !== land) issues.add(`${path}.coast: "${coast.id}" is not in "${land}"`);
  });
  document.unitTypes.forEach((type, index) => {
    const path = `unitTypes[${index}]`;
    const naval = type.kind === "naval";
    if (naval !== (type.seaMoves !== undefined))
      issues.add(`${path}: "${type.id}" ${naval ? "needs" : "cannot have"} seaMoves`);
    if (!naval && type.shoreSupport !== undefined) issues.add(`${path}.shoreSupport: only a naval type gives it`);
  });
  const buildings = idSet(document.buildings);
  document.buildings.forEach((building, index) => {
    building.excludes.forEach((id) => {
      issues.ref(`buildings[${index}].excludes`, id, buildings, "building");
      if (id === building.id) issues.add(`buildings[${index}].excludes: a building cannot exclude itself`);
    });
  });
}
