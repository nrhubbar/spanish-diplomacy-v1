// What each scenario's data contains, judged from its units, links and connections, so the
// screens can leave out what a scenario has not (Europe 1805: no aircraft, trucks or railways).
import { describe, expect, it } from "vitest";
import { moveRoutes } from "../../../main/engine/movement/routes";
import { initialGameState } from "../../../main/engine/resolution";
import type { Scenario, ScenarioId } from "../../../main/engine/types";
import { moveModeName, scenarioFeatures } from "../../../main/presentation/rules/features";
import { modeNames } from "../../../main/presentation/rules/features";
import { faction, shippedRegistry, spainId, territory, tiny, unit } from "../../support/support";

const europe = (): Scenario => shippedRegistry().require("third-coalition-1805" as ScenarioId).scenario;
const spainAsShipped = (): Scenario => shippedRegistry().require(spainId).scenario;

describe("scenario features", () => {
  it("finds everything in Spain, 1936", () => {
    expect(scenarioFeatures(spainAsShipped())).toEqual({
      aircraft: true,
      buildings: true,
      development: true,
      generals: true,
      moveModes: [
        { mode: "march", name: "March" },
        { mode: "motor", name: "Motor" },
        { mode: "rail", name: "Rail" },
        { mode: "sea", name: "Sea" }
      ],
      rail: true,
      sea: true,
      trucks: true
    });
  });

  it("finds no aircraft, trucks or railways in Europe, 1805, which runs generals without the air module", () => {
    expect(europe().rules).toMatchObject({ air: "none", generals: "roster" });
    expect(scenarioFeatures(europe())).toEqual({
      aircraft: false,
      buildings: true,
      development: true,
      generals: true,
      moveModes: [
        { mode: "march", name: "March" },
        { mode: "motor", name: "Ride" },
        { mode: "sea", name: "Sail" }
      ],
      rail: false,
      sea: true,
      trucks: false
    });
  });

  it("has the 1805 cavalry make the road march the engine calls Motor, which 1805 calls Ride", () => {
    const state = initialGameState(europe());
    const route = moveRoutes(europe(), state, faction("france"), territory("ile-de-france"), [
      unit("fra-d-hautpoul-s-cuirassiers")
    ]).get(territory("swabia"));
    expect(route?.mode).toBe("motor");
    expect(moveModeName(europe(), "motor")).toBe("Ride");
  });

  it("finds a bare scenario bare, naming its modes in the game's own words", () => {
    expect(scenarioFeatures(tiny())).toEqual({
      aircraft: false,
      buildings: false,
      development: false,
      generals: false,
      moveModes: [
        { mode: "march", name: modeNames.march },
        { mode: "sea", name: modeNames.sea }
      ],
      rail: false,
      sea: true,
      trucks: false
    });
  });

  it("counts railways that may yet be built, and none without the rail rules", () => {
    const spain = spainAsShipped();
    const noLines = {
      ...spain,
      links: spain.links.map((link) => ({
        ...link,
        modifiers: link.modifiers.filter((modifier) => modifier.kind !== "rail")
      }))
    };
    expect(scenarioFeatures(noLines).rail).toBe(true);
    const unbuildable: Scenario = Object.fromEntries(
      Object.entries(noLines).filter(([key]) => key !== "linkProjects")
    ) as unknown as Scenario;
    expect(scenarioFeatures(unbuildable).rail).toBe(false);
    const { pass, road } = spain.linkModifiers;
    expect(
      scenarioFeatures({
        ...spain,
        linkModifiers: { ...(pass === undefined ? {} : { pass }), ...(road === undefined ? {} : { road }) }
      }).rail
    ).toBe(false);
  });

  it("counts a road march for trucks alone, and none for foot alone", () => {
    const spain = spainAsShipped();
    const withoutMobile = spain.unitTypes.map((type) => ({
      ...type,
      effects: type.effects.filter((effect) => effect.kind !== "mobile")
    }));
    expect(scenarioFeatures({ ...spain, unitTypes: withoutMobile }).moveModes.map(({ mode }) => mode)).toContain(
      "motor"
    );
    const footOnly = withoutMobile.map((type) => ({
      ...type,
      effects: type.effects.filter((effect) => effect.kind !== "transport")
    }));
    expect(scenarioFeatures({ ...spain, unitTypes: footOnly }).moveModes.map(({ mode }) => mode)).not.toContain(
      "motor"
    );
    expect(scenarioFeatures({ ...spain, unitTypes: footOnly }).trucks).toBe(false);
  });
});
