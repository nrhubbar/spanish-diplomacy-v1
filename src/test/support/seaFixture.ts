import { loadRules } from "../../main/scenarios/loader";
import type {
  FactionId,
  GameState,
  Scenario,
  TerritoryId,
  UnitId,
  UnitState,
  UnitTypeId
} from "../../main/engine/types";
import { initialGameState } from "../../main/engine/resolution";
import { type Json, modularScenario } from "./modularFixture";

/**
 * A small sea for the naval rules: the modular tiny-front world with four sea zones.
 *
 *   westfold ── west-sea ── mid-sea ── east-sea ── harbor
 *   lowlands ──┘               │          └──────── isle
 *                          north-sea
 *
 * Westfold (red) has a port in its town quarter; Harbor (blue) has a port, a Dockyard and a Dry
 * dock; Lowlands (blue) has no port, so it can only be landed on from the sea. Ships: Gunboats (a
 * Port), Frigates (a Dockyard), Ships of the line (a Dry dock, shore support 1). Armies at sea move
 * one zone a turn and fight a fleet at -4.
 */
export function seaDocument(): Json {
  const base = modularScenario();
  const note = "Invented for tests.";
  const naval = (id: string, attack: number, defence: number, seaMoves: number, extra: Json = {}): Json => ({
    id,
    name: id,
    attack,
    defence,
    kind: "naval",
    symbol: "naval",
    orders: ["move", "disband"],
    seaMoves,
    note,
    ...extra
  });
  const sea = (a: string, b: string, coast?: string): Json => ({
    "@type": "sea",
    "@data": { between: [a, b], ...(coast === undefined ? {} : { coast }) }
  });
  const shipyard = ["dockyard", "dry-dock", "commercial-port"];
  const subs = (base["subTerritories"] as Json[]).map((sub) => {
    const id = sub["id"] as string;
    const buildable = [...(sub["buildable"] as string[]), ...shipyard];
    if (id === "west-town-quarter") return { ...sub, port: 1, buildable };
    if (id === "port-quarter")
      return { ...sub, buildings: [...(sub["buildings"] as string[]), "dockyard", "dry-dock"], buildable };
    return { ...sub, buildable };
  });
  return {
    ...base,
    seaZones: ["west-sea", "mid-sea", "east-sea", "north-sea"].map((id) => ({
      id,
      name: id,
      weatherZone: "plains",
      note
    })),
    connections: [
      ...(base["connections"] as Json[]),
      sea("westfold", "west-sea", "west-town-quarter"),
      sea("lowlands", "west-sea"),
      sea("west-sea", "mid-sea"),
      sea("mid-sea", "east-sea"),
      sea("mid-sea", "north-sea"),
      sea("east-sea", "harbor", "port-quarter"),
      sea("east-sea", "isle", "isle")
    ],
    subTerritories: subs,
    unitTypes: [
      ...(base["unitTypes"] as Json[]).map((type) =>
        type["id"] === "foot" ? { ...type, orders: ["move", "withdraw", "replenish", "disband"] } : type
      ),
      naval("gunboat", 2, 2, 1, {
        recruit: { cost: { funds: 3 }, establishment: 100, trainingTurns: 1, requires: [] }
      }),
      naval("frigate", 3, 3, 3, {
        recruit: { cost: { funds: 5 }, establishment: 100, trainingTurns: 1, requires: ["dockyard"] }
      }),
      naval("ship-of-the-line", 6, 6, 2, {
        shoreSupport: 1,
        recruit: { cost: { funds: 8 }, establishment: 100, trainingTurns: 2, requires: ["dry-dock"] }
      })
    ],
    buildings: [
      ...(base["buildings"] as Json[]),
      {
        id: "dockyard",
        name: "Dockyard",
        cost: { funds: 6 },
        turns: 2,
        needsPort: true,
        excludes: ["commercial-port"]
      },
      { id: "dry-dock", name: "Dry dock", cost: { funds: 8 }, turns: 3, needsPort: true, upgradeOf: "dockyard" },
      { id: "commercial-port", name: "Commercial port", cost: { funds: 6 }, turns: 2, needsPort: true }
    ],
    movement: { landingsPerPortLevel: 1, armyAtSea: 1 },
    d20: {
      ...(base["d20"] as Json),
      modifiers: { ...((base["d20"] as Json)["modifiers"] as Json), atSeaDefence: -4 }
    }
  };
}

/** The sea fixture's rules, loaded and checked like a shipped scenario's. */
export function seaWorld(document: Json = seaDocument()): Scenario {
  return loadRules({ scenarioDocument: document, scenarioPath: "sea" }).scenario;
}

export const zone = (id: string): TerritoryId => id as TerritoryId;
export const side = (id: string): FactionId => id as FactionId;

/** One piece for `seaBoard`: its id, faction, place and type. */
export type Piece = readonly [id: string, faction: string, place: string, type: string];

/**
 * The opening board with exactly the given pieces (nothing else on the map), each raised in play
 * at full strength (100 men), so every rule looks them up as it would a recruit.
 */
export function seaBoard(scenario: Scenario, pieces: readonly Piece[], extra: Partial<GameState> = {}): GameState {
  const base = initialGameState(scenario);
  const units: Record<UnitId, UnitState> = {};
  const raised: Record<UnitId, GameState["raised"][UnitId]> = {};
  for (const [id, factionId, place, type] of pieces) {
    raised[id as UnitId] = {
      factionId: side(factionId),
      fullStrength: 100,
      id: id as UnitId,
      type: type as UnitTypeId
    };
    units[id as UnitId] = {
      factionId: side(factionId),
      fatigue: 0,
      id: id as UnitId,
      morale: { demoralized: false, quietTurns: 0 },
      strength: 100,
      territoryId: zone(place)
    };
  }
  return { ...base, raised, units, ...extra };
}
