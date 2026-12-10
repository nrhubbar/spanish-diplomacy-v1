import { describe, expect, it } from "vitest";
import { moveRoutes } from "../../main/engine/movement/routes";
import { initialGameState } from "../../main/engine/resolution";
import { orderLegs } from "../../main/presentation/rules/features";
import { faction, spainWithAir, territory, unit } from "../support/support";

const scenario = spainWithAir();
const start = initialGameState(scenario);
const republic = faction("republic");
const castile = territory("castilla-y-leon");
const madrid = territory("madrid");

describe("the legs a move carries (CT-6)", () => {
  it("carries none for a plain step, and the route's own for a ride", () => {
    const offered = moveRoutes(scenario, start, republic, madrid, [unit("rep-wad-ras-1")]).get(castile);
    if (offered === undefined) throw new Error("fixture");
    expect(orderLegs({ ...offered, shape: "step" })).toBeUndefined();
    const ride = moveRoutes(scenario, start, republic, territory("catalunya"), [unit("rep-durruti-column")]).get(
      castile
    );
    if (ride === undefined) throw new Error("fixture");
    expect(ride.shape).not.toBe("step");
    expect(orderLegs(ride)).toEqual(ride.legs);
  });
});
