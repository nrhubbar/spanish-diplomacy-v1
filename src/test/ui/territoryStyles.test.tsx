// @vitest-environment jsdom
// The generated territory CSS must never reach a marker, or its flags lose their fill.
import { describe, expect, it } from "vitest";
import { initialGameState } from "../../main/engine/resolution";
import type { ScenarioId } from "../../main/engine/types";
import { territoryStyles } from "../../main/map/VectorLayer";
import { staticMapView } from "../../main/map/view";
import { shippedRegistry } from "../support/support";

describe("generated territory CSS", () => {
  for (const id of ["spanish-civil-war-1936", "third-coalition-1805"]) {
    it(`only targets .map-region, never a marker or a label, in ${id}`, () => {
      const { map, scenario } = shippedRegistry().require(id as ScenarioId);
      const game = initialGameState(scenario);
      const css = territoryStyles(
        scenario,
        map,
        game,
        { ...staticMapView, destinationIds: [scenario.territories[0]!.id] },
        () => "hsla(0, 0%, 50%, 1)"
      );
      const selectors = css
        .split("\n")
        .filter((rule) => rule !== "")
        .map((rule) => rule.slice(0, rule.indexOf("{")));
      expect(selectors.length).toBeGreaterThan(5);
      expect(Object.values(game.control).some((control) => control.kind === "contested")).toBe(true);
      for (const selector of selectors) expect(selector).toMatch(/^\.map-region\[data-territory-id="[^"]+"\]$/u);
      expect(css).toMatch(/fill-opacity:/u);
    });
  }
});
