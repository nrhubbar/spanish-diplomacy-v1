import { describe, expect, it } from "vitest";
import { isShip } from "../../main/engine/movement/voyage";
import { resolveTurn } from "../../main/engine/resolution";
import { validateOrder } from "../../main/engine/validation";
import type {
  BuildingId,
  BuildOrder,
  GameState,
  Order,
  RecruitOrder,
  SubTerritoryId,
  UnitTypeId
} from "../../main/engine/types";
import { seaBoard, seaWorld, side, zone } from "../support/seaFixture";

const scenario = seaWorld();
const board = seaBoard(scenario, [["foot-1", "red", "westfold", "foot"]]);

const recruit = (faction: string, territory: string, type: string): RecruitOrder => ({
  factionId: side(faction),
  kind: "recruit",
  territoryId: zone(territory),
  unitTypeId: type as UnitTypeId
});

const build = (faction: string, sub: string, building: string): BuildOrder => ({
  factionId: side(faction),
  kind: "build",
  project: { buildingId: building as BuildingId, kind: "building" },
  subTerritoryId: sub as SubTerritoryId
});

/** The refusal codes of an order, the recruit lock's own refusals included. */
function codes(state: GameState, order: Order): readonly string[] {
  const result = validateOrder(scenario, state, order);
  if (result.ok) return [];
  const { refusal } = result;
  return refusal.code === "recruit-locked" ? refusal.refusals.map((each) => each.code) : [refusal.code];
}

describe("shipyards", () => {
  it("raise each ship where its side holds a port with the building its type needs", () => {
    expect(codes(board, recruit("blue", "harbor", "gunboat"))).toEqual([]);
    expect(codes(board, recruit("blue", "harbor", "frigate"))).toEqual([]);
    expect(codes(board, recruit("blue", "harbor", "ship-of-the-line"))).toEqual([]);
    expect(codes(board, recruit("red", "westfold", "gunboat"))).toEqual([]);
    expect(codes(board, recruit("red", "westfold", "frigate"))).toEqual(["requirements-missing"]);
    expect(codes(board, recruit("red", "highlands", "gunboat"))).toEqual(["needs-port"]);
  });

  it("launch a recruit in its port, from where it sails", () => {
    let state = board;
    for (const [turn, submissions] of [
      [1, [{ factionId: side("blue"), orders: [recruit("blue", "harbor", "gunboat")] }]],
      [2, []]
    ] as const) {
      state = resolveTurn(scenario, state, submissions, turn).finalState;
    }
    const ships = Object.values(state.units).filter((unit) => isShip(scenario, state.raised, unit.id));
    expect(ships.map((ship) => [ship.factionId, ship.territoryId])).toEqual([["blue", "harbor"]]);
  });

  it("need a port for a Dockyard or a Commercial port, which cannot stand together", () => {
    expect(codes(board, build("red", "west-hills", "dockyard"))).toEqual(["needs-port"]);
    expect(codes(board, build("red", "west-town-quarter", "dockyard"))).toEqual([]);
    expect(codes(board, build("blue", "port-quarter", "commercial-port"))).toEqual(["excluded-by"]);
    const queued: GameState = {
      ...board,
      subTerritories: {
        ...board.subTerritories,
        ["west-town-quarter" as SubTerritoryId]: {
          ...board.subTerritories["west-town-quarter" as SubTerritoryId],
          queue: [
            {
              factionId: side("red"),
              paid: {},
              progress: 0,
              project: { buildingId: "commercial-port" as BuildingId, kind: "building" }
            }
          ]
        } as GameState["subTerritories"][SubTerritoryId]
      }
    };
    expect(codes(queued, build("red", "west-town-quarter", "dockyard"))).toEqual(["excluded-by"]);
  });

  it("build a Dry dock only on a Dockyard", () => {
    expect(codes(board, build("red", "west-town-quarter", "dry-dock"))).toEqual(["needs-building"]);
  });
});
