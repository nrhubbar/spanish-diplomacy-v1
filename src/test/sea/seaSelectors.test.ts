import { describe, expect, it } from "vitest";
import { actionsFor, forcesFor, targetsFor } from "../../main/engine/actions";
import { moveRoutes } from "../../main/engine/movement/routes";
import type { UnitId } from "../../main/engine/types";
import { routeStops } from "../../main/presentation/board/rail";
import { placeFacts } from "../../main/presentation/card/placeFacts";
import { seaBoard, seaWorld, side, zone } from "../support/seaFixture";

const scenario = seaWorld();
const state = seaBoard(scenario, [
  ["frigate-b", "blue", "harbor", "frigate"],
  ["gunboat-b", "blue", "east-sea", "gunboat"],
  ["foot-r", "red", "west-sea", "foot"],
  ["foot-w", "red", "westfold", "foot"]
]);
const blue = side("blue");
const red = side("red");

describe("the player's queries at sea", () => {
  it("answer for a sea zone, a ship and an army at sea without failing", () => {
    expect(actionsFor(scenario, state, blue, { kind: "place", territoryId: zone("east-sea") }, [])).not.toEqual([]);
    expect(actionsFor(scenario, state, blue, { kind: "unit", unitId: "frigate-b" as UnitId }, [])).not.toEqual([]);
    expect(actionsFor(scenario, state, red, { kind: "unit", unitId: "foot-r" as UnitId }, [])).not.toEqual([]);
    const sailing = targetsFor(
      scenario,
      state,
      blue,
      { from: zone("harbor"), kind: "move", unitIds: ["frigate-b" as UnitId] },
      []
    );
    expect(sailing.map((offer) => offer.target)).toContainEqual({ kind: "territory", territoryId: "east-sea" });
    const toSea = forcesFor(scenario, state, blue, zone("mid-sea"), []);
    expect(toSea.map((force) => force.from)).toEqual(expect.arrayContaining(["harbor", "east-sea"]));
    expect(forcesFor(scenario, state, red, zone("lowlands"), []).map((force) => force.from)).toContain("west-sea");
    expect(placeFacts(scenario, state, blue, zone("east-sea"))).toBeDefined();
  });

  it("draw a voyage's stops through the zones it passes", () => {
    const route = moveRoutes(scenario, state, blue, zone("harbor"), ["frigate-b" as UnitId]).get(zone("mid-sea"));
    expect(route?.shape).toBe("voyage");
    expect(route === undefined ? [] : routeStops(scenario, route).map((stop) => stop.territory)).toEqual([
      "harbor",
      "east-sea",
      "mid-sea"
    ]);
  });
});
