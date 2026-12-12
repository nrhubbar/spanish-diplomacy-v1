import { holdsWhole } from "../partition/holders";
import type { FactionId, GameState, Scenario, SubTerritoryId, TerritoryId } from "../types";
import { neighborsOf } from "../lookup";

const heldCache = new WeakMap<GameState, Map<FactionId, ReadonlySet<TerritoryId>>>();

/** Territories a faction holds whole, worked out once for each faction on a board. */
function heldTerritories(scenario: Scenario, state: GameState, factionId: FactionId): ReadonlySet<TerritoryId> {
  const byFaction = heldCache.get(state) ?? new Map<FactionId, ReadonlySet<TerritoryId>>();
  heldCache.set(state, byFaction);
  const known = byFaction.get(factionId);
  if (known !== undefined) return known;
  const held = new Set(
    scenario.territories
      .filter((territory) => holdsWhole(scenario, state, territory.id, factionId))
      .map((territory) => territory.id)
  );
  byFaction.set(factionId, held);
  return held;
}

/** What joins two sides for trade: a border territory of the first, or a port it holds. Absent under the `any` rule. */
export type TradeLink =
  | { readonly kind: "border"; readonly territoryId: TerritoryId }
  | { readonly kind: "port"; readonly subTerritoryId: SubTerritoryId };

/** The port sub-territories a faction holds. */
function portsHeld(state: GameState, factionId: FactionId): SubTerritoryId[] {
  return Object.entries(state.subTerritories)
    .filter(([, site]) => site.port > 0 && site.holder === factionId)
    .map(([id]) => id as SubTerritoryId);
}

/**
 * How two sides are linked for a trade agreement, seen from the first: `null` when they are not,
 * `undefined` when the rule links everyone, otherwise the border territory the first holds or the
 * port it holds. Read from the board as it stands.
 */
export function tradeLinkOf(
  scenario: Scenario,
  state: GameState,
  a: FactionId,
  b: FactionId
): TradeLink | null | undefined {
  const rule = scenario.diplomacy?.trade.link ?? "any";
  if (rule === "any") return undefined;
  const mine = heldTerritories(scenario, state, a);
  const theirs = heldTerritories(scenario, state, b);
  for (const territoryId of mine) {
    if (neighborsOf(scenario, territoryId).some((n) => n.kind === "land" && theirs.has(n.territoryId)))
      return { kind: "border", territoryId };
  }
  // A commercial port the first side holds is its link, when it has one (`commercialPort`).
  const building = scenario.diplomacy?.trade.commercial?.buildingId;
  const ports = portsHeld(state, a);
  const own = ports.find((id) => hasBuilding(state, id, building)) ?? ports[0];
  if (own !== undefined && portsHeld(state, b).length > 0) return { kind: "port", subTerritoryId: own };
  return null;
}

const hasBuilding = (state: GameState, id: SubTerritoryId, building: string | undefined): boolean =>
  building !== undefined && (state.subTerritories[id]?.buildings ?? []).some((held) => held === building);

/**
 * The commercial port a side trades through with a partner, and the percent it earns there: only a
 * sea-linked trade (the link is a port) whose port is the side's own with the scenario's commercial
 * building. A border, or the `any` rule, keeps the scenario's percent: undefined then, or when the
 * scenario names no commercial building.
 */
export function commercialPort(
  scenario: Scenario,
  state: GameState,
  earner: FactionId,
  partner: FactionId
): { readonly percent: number; readonly subTerritoryId: SubTerritoryId } | undefined {
  const commercial = scenario.diplomacy?.trade.commercial;
  if (commercial === undefined) return undefined;
  const link = tradeLinkOf(scenario, state, earner, partner);
  if (link?.kind !== "port" || !hasBuilding(state, link.subTerritoryId, commercial.buildingId)) return undefined;
  return { percent: commercial.percent, subTerritoryId: link.subTerritoryId };
}

/** Whether two sides are linked for a trade agreement (see `tradeLinkOf`). */
export function tradeLinked(scenario: Scenario, state: GameState, a: FactionId, b: FactionId): boolean {
  return tradeLinkOf(scenario, state, a, b) !== null;
}
