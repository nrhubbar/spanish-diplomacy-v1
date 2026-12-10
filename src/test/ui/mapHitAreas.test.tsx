// @vitest-environment jsdom
// A tap on a place reaches it, whatever the map draws over it. The
// map's layers over the regions are drawn with the app's own stylesheet; jsdom lays nothing out,
// so each element's computed `pointer-events` stands in for the browser's hit test.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { compile } from "sass";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { initialGameState } from "../../main/engine/resolution";
import type { AirMissionOrder, SubTerritoryId } from "../../main/engine/types";
import { CampaignMap } from "../../main/map/CampaignMap";
import { defaultLayers } from "../../main/map/layers/layerChoice";
import { cancelDrag, setDropHandler } from "../../main/map/unitDrag";
import { type MapView, staticMapView } from "../../main/map/view";
import { mapWords } from "../../main/screens/MapScreenFrame";
import { standingBattle } from "../support/battleFixtures";
import { faction, shippedRegistry, spainId, territory, unit } from "../support/support";

let sheet: HTMLStyleElement | undefined;
beforeAll(() => {
  sheet = document.createElement("style");
  sheet.textContent = compile("src/main/style.scss").css;
  document.head.append(sheet);
  return () => {
    sheet?.remove();
  };
});

afterEach(() => {
  cancelDrag();
  cleanup();
  vi.restoreAllMocks();
});

const republic = faction("republic");
const bombers = unit("rep-breguet-bombers");
const madrid = territory("madrid");
const raid: AirMissionOrder = {
  factionId: republic,
  kind: "air-mission",
  mission: { kind: "raid", subTerritoryId: "burgos" as SubTerritoryId },
  unitId: bombers
};

async function renderSpain(view: MapView) {
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(1280);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(704);
  const pkg = shippedRegistry().require(spainId);
  const assets = await shippedRegistry().loadAssets(spainId);
  render(
    <CampaignMap
      assets={assets}
      game={initialGameState(pkg.scenario)}
      layers={defaultLayers}
      scenarioPackage={pkg}
      view={view}
      viewer={republic}
      words={mapWords(pkg.scenario)}
    />
  );
  return screen.findByRole("application", { name: /map/u });
}

/** What a tap may land on, over the regions: a part of a place, a fold chip, a unit, or a button. */
const ownTarget = "[data-territory-id], [data-fold], [data-unit-id], button, .visually-hidden";

/** Everything drawn over the regions that would take a tap meant for the place beneath. */
function tapThieves(surface: HTMLElement): readonly string[] {
  const vector = surface.querySelector(".map-vector");
  const layers = [...surface.children].filter(
    (each) => vector !== null && (vector.compareDocumentPosition(each) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0
  );
  expect(layers.length).toBeGreaterThan(3);
  return layers
    .flatMap((layer) => [layer, ...layer.querySelectorAll("*")])
    .filter((each) => getComputedStyle(each).pointerEvents !== "none" && each.closest(ownTarget) === null)
    .map((each) => `${each.tagName.toLowerCase()}.${each.getAttribute("class") ?? ""}`);
}

describe("Revision 4: a tap on a place reaches it (items 1 and 5)", () => {
  it("lets every tap through the air layer, the leader lines, the pins and the stacks to the place beneath", async () => {
    const surface = await renderSpain({
      ...staticMapView,
      destinationIds: [territory("castilla-y-leon")],
      destinationPins: new Map([[territory("castilla-y-leon"), 1]]),
      outcomes: [standingBattle],
      plannedAirMissions: [raid],
      selectedAircraftId: bombers,
      selectedTerritoryId: madrid,
      selectedUnitIds: new Set([unit("rep-madrid-security")])
    });
    // The selected aircraft's range ring and its planned mission are drawn (Air Support's target step).
    expect(document.querySelector(".air-range-ring")).not.toBeNull();
    expect(document.querySelector(".air-mission-line")).not.toBeNull();
    expect(tapThieves(surface)).toEqual([]);
  });

  it("selects a place by mouse or finger, after a pan, a tap on a marker and a cancelled drag", async () => {
    const onSelectTerritory = vi.fn();
    const onSelectNothing = vi.fn();
    const undrop = setDropHandler(vi.fn());
    const surface = await renderSpain({
      ...staticMapView,
      onSelectNothing,
      onSelectTerritory,
      onToggleUnit: vi.fn(),
      selectedAircraftId: bombers
    });
    const region = document.querySelector<HTMLElement>('.map-region[data-territory-id="galicia"]')!;
    const marker = document.querySelector<HTMLElement>('.map-marker[data-territory-id="madrid"]')!;
    const press = (type: string, target: EventTarget, x: number, kind = "mouse"): void => {
      const event = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: 10 });
      Object.defineProperty(event, "pointerId", { value: 1 });
      Object.defineProperty(event, "pointerType", { value: kind });
      act(() => {
        target.dispatchEvent(event);
      });
    };
    const tap = (target: HTMLElement, kind = "mouse"): void => {
      press("pointerdown", target, 10, kind);
      press("pointerup", target, 10, kind);
      fireEvent.click(target);
    };
    for (const kind of ["mouse", "touch"]) {
      // A pan swallows its own click, and only that one.
      press("pointerdown", surface, 10, kind);
      press("pointermove", surface, 120, kind);
      press("pointerup", surface, 120, kind);
      fireEvent.click(surface);
      expect(onSelectTerritory).not.toHaveBeenCalled();
      tap(region, kind);
      expect(onSelectTerritory).toHaveBeenLastCalledWith("galicia", kind);
      tap(marker, kind);
      expect(onSelectTerritory).toHaveBeenLastCalledWith("madrid", kind);
      onSelectTerritory.mockClear();
    }
    // A drag of a marker's units cancelled with Escape swallows its click; the next tap selects.
    press("pointerdown", marker, 10);
    press("pointermove", marker, 300);
    act(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    });
    press("pointerup", marker, 300);
    fireEvent.click(marker);
    expect(onSelectTerritory).not.toHaveBeenCalled();
    await act(async () => {
      await new Promise((done) => {
        setTimeout(done, 0);
      });
    });
    tap(region);
    expect(onSelectTerritory).toHaveBeenLastCalledWith("galicia", "mouse");
    expect(onSelectNothing).not.toHaveBeenCalled();
    undrop();
  });
});
