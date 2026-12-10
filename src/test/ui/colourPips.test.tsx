// @vitest-environment jsdom
// The plain colour pip kept behind `flagPips`, for the play-tester to compare.
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { initialGameState } from "../../main/engine/resolution";
import { MarkerLayer } from "../../main/map/MarkerLayer";
import { markerMetrics, strongestForce, territoryMarkers } from "../../main/map/markers";
import { mapWords } from "../../main/screens/MapScreenFrame";
import { spain } from "../support/support";

vi.mock("../../main/map/detail", async (original) => ({
  ...(await original<typeof import("../../main/map/detail")>()),
  flagPips: false
}));

afterEach(cleanup);

describe("colour pips", () => {
  it("draw a plain disc in the side's colour with no flag", () => {
    const scenario = spain();
    const markers = territoryMarkers(scenario, initialGameState(scenario));
    const marker = markers[0]!;
    render(
      <MarkerLayer
        describe={mapWords(scenario).marker}
        markers={new Map([[marker.territoryId, marker]])}
        metrics={markerMetrics(14)}
        placements={[{ box: { height: 20, width: 40, x: 20, y: 20 }, level: 3, territoryId: marker.territoryId }]}
        selectedTerritoryId={undefined}
        strongest={strongestForce(markers)}
        toScreen={(point) => point}
        viewport={{ height: 400, width: 400 }}
      />
    );
    const pip = document.querySelector<HTMLElement>(".map-pip")!;
    expect(pip).toHaveAttribute("data-pip", "colour");
    expect(pip.querySelector("svg")).toBeNull();
  });
});
