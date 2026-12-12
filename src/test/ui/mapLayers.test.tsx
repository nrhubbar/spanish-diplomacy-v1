// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { preloadLazyScreens } from "../support/lazyScreens";
import { App } from "../../main/app";
import { initialGameState } from "../../main/engine/resolution";
import type { LinkDefinition, Scenario, ScenarioId, SubTerritoryId, UnitId } from "../../main/engine/types";
import { RegistryContext } from "../../main/hooks";
import { CampaignMap } from "../../main/map/CampaignMap";
import type { LayerId } from "../../main/map/layers/layerChoice";
import {
  autoLayers,
  defaultLayers,
  roadStyle,
  shownLayers,
  showsSubTerritoryBorders,
  toggleLayer
} from "../../main/map/layers/layerChoice";
import { RoadLayer } from "../../main/map/layers/RoadLayer";
import { passTitle, roadKinds, roadSegments } from "../../main/map/layers/roads";
import { type MapView, staticMapView } from "../../main/map/view";
import { mapWords } from "../../main/screens/MapScreenFrame";
import type { ScenarioPackage } from "../../main/scenarios/loader";
import { startGame } from "../../main/state/gameActions";
import { mapLayersChosen } from "../../main/state/mapLayersSlice";
import { paths } from "../../main/state/routing";
import { emptyDraft } from "../../main/state/session";
import { standingBattle } from "../support/battleFixtures";
import {
  faction,
  shippedRegistry,
  spainId,
  territory,
  testRegistry,
  testStore,
  unit,
  testGame
} from "../support/support";
import { t } from "../../main/i18n";
import "../../main/i18n/en/shell";
import "../../main/i18n/en/card";

// The app's lazy screens, loaded before any test looks for one.
beforeAll(preloadLazyScreens);

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const logistics: readonly LayerId[] = ["units", "sub-territories", "rail", "roads"];
const economy: readonly LayerId[] = ["units", "sub-territories"];
const sub = (id: string): SubTerritoryId => id as SubTerritoryId;
const spainPackage = (): ScenarioPackage => testRegistry().require(spainId);
const units = (...ids: string[]): ReadonlySet<UnitId> => new Set(ids.map(unit));

/** The map without its sub-territories. */
function withoutSubTerritories(map: ScenarioPackage["map"]): ScenarioPackage["map"] {
  const bare = { ...map };
  delete (bare as { subTerritories?: unknown }).subTerritories;
  return bare;
}

describe("the map's hit areas", () => {
  async function renderSpain(view: MapView, layers: readonly LayerId[] = defaultLayers) {
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(1280);
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(704);
    const pkg = shippedRegistry().require(spainId);
    const assets = await shippedRegistry().loadAssets(spainId);
    const result = render(
      <CampaignMap
        assets={assets}
        game={initialGameState(pkg.scenario)}
        layers={layers}
        scenarioPackage={pkg}
        view={view}
        viewer={faction("republic")}
        words={mapWords(pkg.scenario)}
      />
    );
    await screen.findByRole("application", { name: /map/u });
    return { ...result, pkg };
  }

  it("selects the territory of a region, a marker of any level or a battle mark, and nothing on the sea", async () => {
    const onSelectTerritory = vi.fn();
    const onSelectNothing = vi.fn();
    await renderSpain({ ...staticMapView, onSelectNothing, onSelectTerritory, outcomes: [standingBattle] });
    const markers = [...document.querySelectorAll<HTMLElement>(".map-marker")];
    expect(markers.length).toBeGreaterThan(5);
    // Every marker is a picture of its territory's forces, never a button of its own.
    expect(screen.queryAllByRole("button", { name: /units/u })).toEqual([]);
    const madrid = document.querySelector<HTMLElement>('.map-marker[data-territory-id="madrid"]')!;
    expect(madrid).toHaveAccessibleName(
      /^Madrid\. Republican Government: \d+ units, attack \d+, defence \d+, 2 aircraft$/u
    );
    await userEvent.click(madrid);
    expect(onSelectTerritory).toHaveBeenLastCalledWith("madrid", "mouse");
    // A marker drawn at a smaller level (a box or a pip) is part of its territory too; one drawn as nothing is no target.
    const small = markers.find((marker) => marker.dataset["level"] === "2" || marker.dataset["level"] === "3")!;
    await userEvent.click(small);
    expect(onSelectTerritory).toHaveBeenLastCalledWith(small.dataset["territoryId"], "mouse");
    await userEvent.click(document.querySelector<HTMLElement>(".battle-icon")!);
    expect(onSelectTerritory).toHaveBeenLastCalledWith("asturias", "mouse");
    // A right-click opens the place, as a tap does.
    fireEvent.contextMenu(document.querySelector('.map-region[data-territory-id="galicia"]')!);
    expect(onSelectTerritory).toHaveBeenLastCalledWith("galicia", "mouse");
    fireEvent.click(document.querySelector(".map-surface")!);
    expect(onSelectNothing).toHaveBeenCalledTimes(1);
    fireEvent.pointerDown(document.querySelector(".map-surface")!, { pointerId: 4, pointerType: "touch" });
    fireEvent.click(document.querySelector('.map-region[data-territory-id="aragon"]')!);
    expect(onSelectTerritory).toHaveBeenLastCalledWith("aragon", "touch");
  });

  it("draws one marker per territory with forces, the selected one marked, and no unit counters", async () => {
    const { pkg } = await renderSpain({ ...staticMapView, selectedTerritoryId: territory("madrid") });
    const places = new Set(Object.values(initialGameState(pkg.scenario).units).map((entry) => entry.territoryId));
    const drawn = [...document.querySelectorAll<HTMLElement>(".map-marker")].map(
      (marker) => marker.dataset["territoryId"]
    );
    expect(new Set(drawn).size).toBe(drawn.length);
    expect(drawn.every((id) => places.has(id as never))).toBe(true);
    expect(document.querySelector('.map-marker[data-selected="true"]')).toHaveAttribute("data-territory-id", "madrid");
    expect(document.querySelector(".unit-counter")).toBeNull();
    expect(document.querySelector(".map-surface")).toHaveAttribute("data-max-zoom");
  });

  it("names the deepest zoom it allows, and goes no deeper", async () => {
    await renderSpain(staticMapView);
    const surface = document.querySelector<HTMLElement>(".map-surface")!;
    const limit = Number(surface.dataset["maxZoom"]);
    expect(limit).toBeGreaterThan(1);
    for (let press = 0; press < 60; press += 1) fireEvent.keyDown(surface, { key: "+" });
    expect(Number(surface.dataset["zoom"])).toBeCloseTo(limit, 1);
  });

  it("prints place names at the small text size, so they grow under Large", async () => {
    const ratio = (): number => {
      const label = document.querySelector(".map-territory-labels text")!;
      return Number(label.getAttribute("font-size")) / Number(label.getAttribute("stroke-width"));
    };
    await renderSpain(staticMapView);
    expect(ratio()).toBeCloseTo(14 / 3.5, 3);
    cleanup();
    document.documentElement.style.setProperty("--text-small", "16px");
    try {
      await renderSpain(staticMapView);
      expect(ratio()).toBeCloseTo(16 / 3.5, 3);
    } finally {
      document.documentElement.style.removeProperty("--text-small");
    }
  });

  it("draws less where territories are small on screen, and keeps every marker named and in the page (map-levels)", async () => {
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(412);
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(600);
    const id = "third-coalition-1805" as ScenarioId;
    const pkg = shippedRegistry().require(id);
    const assets = await shippedRegistry().loadAssets(id);
    const onSelectTerritory = vi.fn();
    render(
      <CampaignMap
        assets={assets}
        game={initialGameState(pkg.scenario)}
        layers={defaultLayers}
        scenarioPackage={pkg}
        view={{ ...staticMapView, onSelectTerritory }}
        words={mapWords(pkg.scenario)}
      />
    );
    const map = await screen.findByRole("application", { name: /map/u });
    const levels = (): string[] =>
      [...document.querySelectorAll<HTMLElement>(".map-marker")].map((marker) => marker.dataset["level"] ?? "");
    const out = levels();
    expect(out.length).toBeGreaterThan(20);
    // Zoomed out on a phone most places draw a pip at most, and every one still has its spoken name.
    const small = (levels_: readonly string[]): number =>
      levels_.filter((level) => level === "3" || level === "4").length;
    expect(small(out)).toBeGreaterThan(out.length / 2);
    for (const marker of document.querySelectorAll<HTMLElement>(".map-marker"))
      expect(marker).toHaveAccessibleName(/(units?|ships?), attack \d+, defence \d+|aircraft/u);
    expect(document.querySelector(".marker-fold")).toBeNull();
    for (let press = 0; press < 10; press += 1) fireEvent.keyDown(map, { key: "+" });
    expect(small(levels())).toBeLessThan(small(out));
  });

  it("names cities only at the closest zoom, after the district names (map-levels)", async () => {
    await renderSpain(staticMapView);
    const map = document.querySelector<HTMLElement>(".map-surface")!;
    const names = (): number => document.querySelectorAll(".map-cities text").length;
    const semantic = (): string | undefined => map.dataset["semanticLevel"];
    expect(names()).toBe(0);
    // The marks of the cities (fixes-51: only on territories big enough for them, level 2 or richer) never
    // fall in number as the map zooms in; only their names wait.
    const marks = document.querySelectorAll(".map-cities circle").length;
    expect(marks).toBeGreaterThan(0);
    while (semantic() !== "operational") fireEvent.keyDown(map, { key: "+" });
    // The operational zoom shows district names, not city names yet.
    expect(names()).toBe(0);
    expect(document.querySelectorAll(".map-cities circle").length).toBeGreaterThanOrEqual(marks);
    while (semantic() !== "detail") fireEvent.keyDown(map, { key: "+" });
    expect(names()).toBeGreaterThan(0);
    expect(document.querySelectorAll(".map-cities circle").length).toBeGreaterThanOrEqual(marks);
  });

  it("mounts only the layers that are on", async () => {
    const view = { ...staticMapView, outcomes: [standingBattle] };
    await renderSpain(view, logistics);
    expect(document.querySelector(".road-layer")).not.toBeNull();
    expect(document.querySelector(".map-marker")).not.toBeNull();
    expect(document.querySelector(".battle-icon-layer")).toBeNull();
    expect(document.querySelector(".map-routes, .map-route-line")).toBeNull();
    cleanup();
    vi.restoreAllMocks();
    await renderSpain(view, ["battles"]);
    expect(document.querySelector(".road-layer")).toBeNull();
    expect(document.querySelector(".rail-layer")).toBeNull();
    expect(document.querySelector(".sub-territory-labels")).toBeNull();
    expect(document.querySelector(".battle-icon-layer")).not.toBeNull();
    // With Units off no unit marker is drawn; the battle marks follow Battles alone.
    expect(document.querySelector(".map-marker")).toBeNull();
    // And no marker takes room from a name: with Units off, at least as many names show.
    const namesOff = document.querySelectorAll(".map-territory-labels text").length;
    cleanup();
    vi.restoreAllMocks();
    await renderSpain(view, ["units", "battles"]);
    expect(document.querySelectorAll(".map-territory-labels text").length).toBeLessThanOrEqual(namesOff);
  });
});

describe("layer switches", () => {
  it("opens with units, districts, rail, orders and battles on, and no roads", () => {
    expect(defaultLayers).toEqual(["units", "sub-territories", "rail", "order-lines", "battles"]);
  });

  it("toggles a layer keeping Settings' order", () => {
    const withRoads = toggleLayer(defaultLayers, "roads");
    expect(withRoads).toEqual(["units", "sub-territories", "rail", "roads", "order-lines", "battles"]);
    expect(toggleLayer(withRoads, "roads")).toEqual(defaultLayers);
    expect(toggleLayer(defaultLayers, "units")).not.toContain("units");
  });

  it("switches layers on by itself while an order is given, keeping the player's choice", () => {
    const idle = { ...staticMapView };
    expect(autoLayers(idle)).toEqual([]);
    expect(autoLayers({ ...idle, selectedUnitIds: units("a") })).toEqual(["rail"]);
    expect(autoLayers({ ...idle, destinationIds: [territory("madrid")], selectedUnitIds: units("a") })).toEqual([
      "rail",
      "roads",
      "order-lines"
    ]);
    expect(autoLayers({ ...idle, selectedAircraftId: unit("plane") })).toEqual(["order-lines"]);
    // Destinations without a selection (a report's highlights) switch nothing on.
    expect(autoLayers({ ...idle, destinationIds: [territory("madrid")] })).toEqual([]);
    expect(
      shownLayers(economy, { ...idle, destinationIds: [territory("madrid")], selectedUnitIds: units("a") })
    ).toEqual(["units", "sub-territories", "rail", "roads", "order-lines"]);
    expect(shownLayers(economy, idle)).toEqual(economy);
  });

  it("shows every sub-territory border past 250% zoom, with the Sub-territories layer on", () => {
    expect(showsSubTerritoryBorders(2.25, defaultLayers)).toBe(false);
    expect(showsSubTerritoryBorders(2.5, defaultLayers)).toBe(false);
    expect(showsSubTerritoryBorders(2.75, defaultLayers)).toBe(true);
    expect(showsSubTerritoryBorders(4, ["rail"])).toBe(false);
  });

  it("draws main roads heavier and solid, tracks faint and dashed", () => {
    const main = roadStyle("main");
    const track = roadStyle("track");
    expect(main.width).toBeGreaterThan(track.width);
    expect(main.opacity).toBeGreaterThan(track.opacity);
    expect(main.dash).toBeUndefined();
    expect(track.dash).toBeDefined();
  });
});

describe("roads and passes from the links", () => {
  it("joins the towns of linked sub-territories, naming passes", () => {
    const { map, scenario } = spainPackage();
    const segments = roadSegments(scenario, map);
    expect(segments.length).toBeGreaterThan(50);
    expect(segments.some((segment) => segment.level === "main")).toBe(true);
    expect(segments.some((segment) => segment.level === "track")).toBe(true);
    const passes = segments.flatMap((segment) => (segment.pass === undefined ? [] : [segment.pass]));
    expect(passes).toContain(t("card.factPass", { name: "Somosierra, mountain" }));
    expect(roadKinds(scenario)).toEqual({ main: true, pass: true, track: true });
  });

  it("leaves out links with neither road nor pass, or unplaced, and marks a pass without a road", () => {
    const { map, scenario } = spainPackage();
    const [first] = scenario.links;
    const bare: LinkDefinition = { ...first!, modifiers: [{ kind: "rail", level: "single" }] };
    const passOnly: LinkDefinition = { ...first!, modifiers: [{ kind: "pass", name: "Test" }] };
    const nowhere: LinkDefinition = { ...first!, a: sub("nowhere"), modifiers: [{ kind: "road", level: "main" }] };
    const withLinks = (links: readonly LinkDefinition[], extra: Partial<Scenario> = {}): Scenario => ({
      ...scenario,
      ...extra,
      links
    });
    expect(roadSegments(withLinks([bare, nowhere]), map)).toEqual([]);
    expect(roadSegments(withLinks([passOnly], { linkModifiers: {} }), map)).toEqual([
      expect.objectContaining({ level: undefined, pass: "Test" })
    ]);
    expect(roadSegments(scenario, withoutSubTerritories(map))).toEqual([]);
    expect(passTitle("Pajares", undefined)).toBe("Pajares");
    expect(roadKinds(withLinks([bare]))).toEqual({ main: false, pass: false, track: false });
  });

  it("draws roads as lines and each pass as a named chevron that keeps its click", async () => {
    const scenarioPackage = spainPackage();
    const onClick = vi.fn();
    const { container } = render(
      <svg onClick={onClick}>
        <RoadLayer scenarioPackage={scenarioPackage} toScreen={(point) => point} />
      </svg>
    );
    const lines = container.querySelectorAll(".road-line");
    expect(lines.length).toBeGreaterThan(50);
    expect(container.querySelector(".road-line[data-level='track']")).toHaveAttribute("stroke-dasharray", "3 3");
    expect(container.querySelector(".road-line[data-level='main']")).not.toHaveAttribute("stroke-dasharray");
    const pass = screen.getByRole("img", { name: t("card.factPass", { name: "Somosierra, mountain" }) });
    expect(pass.querySelector("title")).toHaveTextContent(t("card.factPass", { name: "Somosierra, mountain" }));
    await userEvent.click(pass);
    expect(onClick).not.toHaveBeenCalled();
  });

  it("draws nothing without roads on the map, and marks a road-less pass without a line", () => {
    const scenarioPackage = spainPackage();
    const { container } = render(
      <svg>
        <RoadLayer
          scenarioPackage={{ ...scenarioPackage, map: withoutSubTerritories(scenarioPackage.map) }}
          toScreen={(point) => point}
        />
      </svg>
    );
    expect(container.querySelector(".road-layer")).toBeNull();
    cleanup();
    const [first] = scenarioPackage.scenario.links;
    const scenario = {
      ...scenarioPackage.scenario,
      links: [{ ...first!, modifiers: [{ kind: "pass" as const, name: "Test" }] }]
    };
    const { container: passOnly } = render(
      <svg>
        <RoadLayer scenarioPackage={{ ...scenarioPackage, scenario }} toScreen={(point) => point} />
      </svg>
    );
    expect(passOnly.querySelector(".road-line")).toBeNull();
    expect(passOnly.querySelector(".road-pass")).not.toBeNull();
  });
});

describe("the map layers", () => {
  it("keeps the player's choice in the store, so it survives the map remounting", async () => {
    const registry = shippedRegistry();
    const { scenario } = registry.require(spainId);
    const store = testStore({
      game: {
        session: {
          draft: emptyDraft,
          factionId: faction("republic"),
          game: {
            assignments: {},
            history: [],
            ready: [],
            scenarioId: spainId,
            gameId: testGame,
            state: initialGameState(scenario)
          },
          phase: "planning"
        }
      }
    });
    render(
      <Provider store={store}>
        <RegistryContext value={registry}>
          <MemoryRouter initialEntries={[paths.orders]}>
            <App />
          </MemoryRouter>
        </RegistryContext>
      </Provider>
    );
    await screen.findByRole("application", { name: /map/u });
    // The switches move under More; the map draws the store's choice, and no toolbar of its own.
    expect(screen.queryByText("Layers")).toBeNull();
    expect(document.querySelector(".road-layer")).toBeNull();
    act(() => {
      store.dispatch(mapLayersChosen(logistics));
    });
    expect(document.querySelector(".road-layer")).not.toBeNull();
  });
});

describe("the layers choice and a new game", () => {
  it("switches Units back on when a game starts, whatever was chosen", () => {
    const store = testStore();
    store.dispatch(mapLayersChosen(["battles"]));
    store.dispatch(startGame());
    expect(store.getState().mapLayers.chosen).toEqual(["units", "battles"]);
    store.dispatch(startGame());
    expect(store.getState().mapLayers.chosen).toEqual(["units", "battles"]);
  });
});
