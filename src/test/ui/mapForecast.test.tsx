// @vitest-environment jsdom
// Planned attacks forecast on the map. A box on each attack
// line with its attack, and at the deepest zoom the whole invasion's chance; lines coloured by band.
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { operationOn } from "../../main/engine/actions";
import { initialGameState } from "../../main/engine/resolution";
import type { AirMissionOrder, ForecastBands, MoveOrder, Order, ScenarioId, UnitId } from "../../main/engine/types";
import { AttackBoxLayer } from "../../main/map/AttackBoxLayer";
import {
  attackBoxRows,
  attackBoxSize,
  attackBoxSpots,
  bandDashes,
  bandLegend,
  describeAttackLine,
  forecastBand,
  forecastBands,
  laneShare,
  type LineForecast,
  lineForecasts,
  placeAttackBoxes,
  placeForecasts,
  placeKey,
  plannedOf
} from "../../main/map/attackForecast";
import { CampaignMap } from "../../main/map/CampaignMap";
import { defaultLayers } from "../../main/map/layers/layerChoice";
import { markerMetrics } from "../../main/map/markers";
import { legendEntries, MapLegend } from "../../main/map/MapLegend";
import { RouteLayer } from "../../main/map/RouteLayer";
import { groupRoutes, pointAlong, type RouteGroup, routeShape } from "../../main/map/routes";
import { type MapView, staticMapView } from "../../main/map/view";
import { groupFigures } from "../../main/presentation/card/army";
import { moveForecast } from "../../main/presentation/orders/forecast";
import { mapWords } from "../../main/screens/MapScreenFrame";
import { forecastBandsSchema, themeSchema } from "../../main/scenarios/schema/coreSchema";
import { faction, move, shippedRegistry, spainId, spainWithAir, territory, tiny, unit } from "../support/support";
import { t } from "../../main/i18n";
import "../../main/i18n/en/shell";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const scenario = spainWithAir();
const start = initialGameState(scenario);
const republic = faction("republic");
const castile = territory("castilla-y-leon");
const bands = (): ForecastBands => {
  const found = scenario.theme?.forecastBands;
  if (found === undefined) throw new Error("Spain has forecast bands.");
  return found;
};

/** Two lines into Castilla y León, two units from Madrid and one from Cantabria, and a fighter over it. */
const fromMadrid = [
  move("republic", "rep-wad-ras-1", "madrid", "castilla-y-leon"),
  move("republic", "rep-covadonga-4", "madrid", "castilla-y-leon")
];
const fromCantabria = move("republic", "rep-santander-column", "cantabria", "castilla-y-leon");
const support: AirMissionOrder = {
  factionId: republic,
  kind: "air-mission",
  mission: { kind: "support", territoryId: castile },
  unitId: unit("rep-ni52-fighters")
};
/** Into the Republic's own Castilla-La Mancha, and into La Rioja, where nobody stands. */
const ownPlace = move("republic", "rep-madrid-security", "madrid", "castilla-la-mancha");
const emptyPlace = move("republic", "rep-basque-column", "pais-vasco", "la-rioja");
const moves: readonly MoveOrder[] = [...fromMadrid, fromCantabria, ownPlace, emptyPlace];
const planned: readonly Order[] = [...moves, support];

const forecast = (overrides: Partial<LineForecast> = {}): LineForecast => ({
  attack: 42,
  band: "unlikely",
  chance: 0.25,
  count: 2,
  factionId: republic,
  to: castile,
  ...overrides
});

describe("the band of a chance", () => {
  const edges = { evenFrom: 0.3, likelyFrom: 0.7 };

  it("reads 0% as impossible, then unlikely, even and likely at the scenario's thresholds", () => {
    expect([0, 0.004, 0.005, 0.29, 0.3, 0.69, 0.7, 1].map((chance) => forecastBand(chance, edges))).toEqual([
      "impossible",
      "impossible",
      "unlikely",
      "unlikely",
      "even",
      "even",
      "likely",
      "likely"
    ]);
  });

  it("judges by the percentage shown, so a sum a hair under 30% is even", () => {
    expect(0.1 + 0.2 - 0.0000001).toBeLessThan(0.3);
    expect(forecastBand(0.1 + 0.2 - 0.0000001, edges)).toBe("even");
    expect(forecastBand(0.7 - 0.0000001, edges)).toBe("likely");
  });

  it("follows other thresholds", () => {
    expect([0.45, 0.5, 0.89, 0.9].map((chance) => forecastBand(chance, { evenFrom: 0.5, likelyFrom: 0.9 }))).toEqual([
      "unlikely",
      "even",
      "even",
      "likely"
    ]);
  });

  it("gives every band its own broken dash", () => {
    expect(forecastBands).toEqual(["impossible", "unlikely", "even", "likely"]);
    const dashes = forecastBands.map((band) => bandDashes[band].join(" "));
    expect(new Set(dashes).size).toBe(4);
    for (const band of forecastBands) expect(bandDashes[band].length).toBeGreaterThanOrEqual(2);
  });
});

describe("the whole invasion's chance", () => {
  it("counts every planned line and the Ground Support over the place, as the place card does", () => {
    const places = placeForecasts(scenario, start, planned);
    expect([...places.keys()]).toEqual([placeKey(republic, castile)]);
    const place = places.get(placeKey(republic, castile));
    const operation = operationOn(scenario, start, republic, castile, planned);
    expect(operation?.estimate.kind).toBe("battle");
    expect(place?.chance).toBe(operation?.estimate.kind === "battle" ? operation.estimate.takeChance : Number.NaN);
    expect([...(place?.unitIds ?? [])].sort()).toEqual(["rep-covadonga-4", "rep-santander-column", "rep-wad-ras-1"]);
    expect(operation?.aircraftIds).toEqual([unit("rep-ni52-fighters")]);
    // The card's forecast of the same plan prints the same chance.
    const card = moveForecast(scenario, start, republic, "invade", castile, planned, []);
    expect(card.odds?.text).toContain(`${String(Math.round((place?.chance ?? 0) * 100))}%`);
  });

  it("changes with the support aircraft, and is the same whichever line asks", () => {
    const without = placeForecasts(scenario, start, moves).get(placeKey(republic, castile));
    const withSupport = placeForecasts(scenario, start, planned).get(placeKey(republic, castile));
    expect(withSupport?.chance).toBeGreaterThan(without?.chance ?? 1);
    const routes = groupRoutes(moves, [], scenario, start);
    const lines = lineForecasts(scenario, start, routes, placeForecasts(scenario, start, planned), bands());
    const attacks = routes.flatMap((route) => {
      const line = lines.get(route.key);
      return line === undefined ? [] : [{ line, route }];
    });
    expect(attacks.map(({ route }) => route.from)).toEqual(["madrid", "cantabria"]);
    expect(new Set(attacks.map(({ line }) => line.chance))).toEqual(new Set([withSupport?.chance]));
    // Each line shows its own units' attack, as the map's unit box counts it.
    for (const { line, route } of attacks) {
      expect(line.attack).toBe(
        groupFigures(
          scenario,
          start,
          route.unitIds.map((id) => start.units[id]!)
        ).attack
      );
      expect(line.count).toBe(route.unitIds.length);
      expect(line.band).toBe(forecastBand(line.chance!, bands()));
    }
    expect(attacks[0]?.line.attack).not.toBe(attacks[1]?.line.attack);
  });

  it("gives no forecast to a move into the side's own place or an empty one", () => {
    expect(operationOn(scenario, start, republic, territory("castilla-la-mancha"), [ownPlace])?.estimate.kind).toBe(
      "reinforcement"
    );
    expect(operationOn(scenario, start, republic, territory("la-rioja"), [emptyPlace])?.estimate.kind).toBe(
      "unopposed"
    );
    const places = placeForecasts(scenario, start, [ownPlace, emptyPlace]);
    expect(places.size).toBe(0);
    const routes = groupRoutes([ownPlace, emptyPlace], [], scenario, start);
    expect(lineForecasts(scenario, start, routes, placeForecasts(scenario, start, planned), bands()).size).toBe(0);
  });

  it("gives a move into contested ground the side fights in its attack, but no chance, as the place card gives none", () => {
    const aragon = territory("aragon");
    const join = move("republic", "rep-durruti-column", "catalunya", "aragon");
    expect(start.control[aragon]?.kind).toBe("contested");
    expect(moveForecast(scenario, start, republic, "move", aragon, [], [join]).odds).toBeUndefined();
    const place = placeForecasts(scenario, start, [join]).get(placeKey(republic, aragon));
    expect(place?.unitIds).toEqual([unit("rep-durruti-column")]);
    expect(place?.chance).toBeUndefined();
    const routes = groupRoutes([join], [], scenario, start);
    const [line] = [
      ...lineForecasts(scenario, start, routes, placeForecasts(scenario, start, [join]), bands()).values()
    ];
    expect(line?.attack).toBeGreaterThan(0);
    expect(line?.chance).toBeUndefined();
    expect(line?.band).toBeUndefined();
    expect(describeAttackLine(scenario, line!)).toBe(
      `1 unit joining the fight for Aragón, attack ${String(line?.attack)}`
    );
    // No band to explain: the legend leaves the bands out.
    expect(
      legendEntries(scenario, start, { ...staticMapView, plannedOrders: [join] }).filter((entry) =>
        entry.startsWith("forecast-")
      )
    ).toEqual([]);
  });

  it("is worked out once per board and plan", () => {
    const first = placeForecasts(scenario, start, planned);
    expect(placeForecasts(scenario, start, [...planned])).toBe(first);
    expect(placeForecasts(scenario, start, moves)).not.toBe(first);
    expect(placeForecasts(scenario, { ...start }, planned)).not.toBe(first);
  });

  it("works out a new forecast when the plan changes, and serves the same plan from the cache", () => {
    const board = { ...start };
    const first = placeForecasts(scenario, board, planned);
    expect(placeForecasts(scenario, board, planned)).toBe(first);
    // The plan drops the line from Cantabria: a new forecast, without its unit and with a lower chance.
    const edited = planned.filter((order) => order !== fromCantabria);
    const second = placeForecasts(scenario, board, edited);
    expect(second).not.toBe(first);
    expect(second.get(placeKey(republic, castile))?.unitIds).not.toContain(unit("rep-santander-column"));
    expect(second.get(placeKey(republic, castile))?.chance).toBeLessThan(
      first.get(placeKey(republic, castile))?.chance ?? 0
    );
    expect(placeForecasts(scenario, board, edited)).toBe(second);
  });

  it("reads only moves: a Withdraw goes only to a place the side holds whole, which has no battle", () => {
    const withdraw: Order = {
      factionId: republic,
      from: territory("madrid"),
      kind: "withdraw",
      to: territory("castilla-la-mancha"),
      unitId: unit("rep-madrid-security")
    };
    expect(placeForecasts(scenario, start, [withdraw]).size).toBe(0);
    // Drawn as the move it makes (as the planning map does), it still has none.
    expect(placeForecasts(scenario, start, [{ ...withdraw, kind: "move" }]).size).toBe(0);
  });

  it("leaves the band out without the scenario's bands, and skips routes it does not count", () => {
    const routes = groupRoutes(moves, [], scenario, start);
    const places = placeForecasts(scenario, start, planned);
    const lines = lineForecasts(scenario, start, routes, places, undefined);
    expect(lines.size).toBe(2);
    for (const line of lines.values()) expect(line.band).toBeUndefined();
    const madridRoute = routes[0]!;
    const moved: RouteGroup = { ...madridRoute, key: "moved", kind: "moved" };
    const stranger: RouteGroup = { ...madridRoute, key: "stranger", unitIds: ["rep-otumba-9" as UnitId] };
    expect(lineForecasts(scenario, start, [moved, stranger], places, bands()).size).toBe(0);
  });

  it("skips a line whose units are off the ground board, and leaves them out of a shared line", () => {
    const fighters = move("republic", "rep-ni52-fighters", "madrid", "castilla-y-leon");
    const withFighters = [...fromMadrid, fighters];
    const places = placeForecasts(scenario, start, withFighters);
    expect(places.get(placeKey(republic, castile))?.unitIds).not.toContain(unit("rep-ni52-fighters"));
    const madridRoute = groupRoutes(fromMadrid, [], scenario, start)[0]!;
    const alone: RouteGroup = { ...madridRoute, key: "fighters", unitIds: [unit("rep-ni52-fighters")] };
    const shared: RouteGroup = {
      ...madridRoute,
      key: "shared",
      unitIds: [...madridRoute.unitIds, unit("rep-ni52-fighters")]
    };
    const lines = lineForecasts(scenario, start, [alone, shared], places, bands());
    expect([...lines.keys()]).toEqual(["shared"]);
    expect(lines.get("shared")?.count).toBe(2);
    expect(lines.get("shared")?.attack).toBe(
      groupFigures(
        scenario,
        start,
        madridRoute.unitIds.map((id) => start.units[id]!)
      ).attack
    );
  });

  it("reads the plan's moves and air missions", () => {
    expect(plannedOf({ plannedAirMissions: [support], plannedOrders: moves })).toEqual(planned);
    expect(plannedOf({ plannedOrders: moves })).toEqual(moves);
  });
});

describe("where and when the boxes show", () => {
  it("shows boxes from the district names' zoom, and the chance only at the deepest zoom", () => {
    expect(attackBoxRows("overview", 1.2, 4)).toBe("none");
    expect(attackBoxRows("operational", 1.5, 4)).toBe("attack");
    expect(attackBoxRows("detail", 3.9, 4)).toBe("attack");
    expect(attackBoxRows("detail", 4, 4)).toBe("chance");
    expect(attackBoxRows("detail", 3.9995, 4)).toBe("chance");
  });

  it("sits halfway along a line, and later lanes a little either side", () => {
    expect([0, 1, 2, 3].map(laneShare)).toEqual([0.5, 0.35, 0.65, 0.5]);
    const routes = groupRoutes(moves, [], scenario, start);
    const lines = lineForecasts(scenario, start, routes, placeForecasts(scenario, start, planned), bands());
    const points = { anchor: (id: string) => ({ x: id.length * 10, y: 0 }) };
    const spots = attackBoxSpots(routes, lines, points, 1);
    expect(spots.map((spot) => spot.key)).toEqual([...lines.keys()]);
    const first = routes.find((route) => route.key === spots[0]?.key)!;
    expect(spots[0]?.line).toEqual(routeShape(first, points, 1).points);
    expect(spots[0]?.share).toBe(laneShare(first.lane));
    // Nothing in the way: each box sits at its first choice, halfway along.
    const placed = placeAttackBoxes(
      spots,
      (point) => point,
      () => ({ height: 10, width: 10 }),
      []
    );
    expect(placed[0]?.at).toEqual(pointAlong(spots[0]!.line, 0.5));
    // A second and third line between the same places sit a little before and after the middle.
    // (Each lane's line is drawn a little to the side, so each box is measured along its own line.)
    for (const [lane, share] of [
      [1, 0.35],
      [2, 0.65]
    ] as const) {
      const laned = attackBoxSpots([{ ...first, lane }], lines, points, 1);
      expect(laned[0]?.share).toBe(share);
      expect(
        placeAttackBoxes(
          laned,
          (point) => point,
          () => ({ height: 10, width: 10 }),
          []
        )[0]?.at
      ).toEqual(pointAlong(laned[0]!.line, share));
    }
  });

  it("moves a box along its line off a marker or an earlier box, and keeps its place when nothing is clear", () => {
    const line = [
      { x: 0, y: 0 },
      { x: 100, y: 0 }
    ];
    const spot = { forecast: forecast(), key: "a", line, share: 0.5 };
    const size = () => ({ height: 10, width: 10 });
    const identity = (point: { readonly x: number; readonly y: number }) => point;
    // A marker over the middle: the box goes to the next clear place, 35% along.
    expect(placeAttackBoxes([spot], identity, size, [{ height: 20, width: 20, x: 40, y: -10 }])[0]?.at).toEqual({
      x: 35,
      y: 0
    });
    // Two boxes wanting the middle: the second gives way.
    expect(placeAttackBoxes([spot, { ...spot, key: "b" }], identity, size, []).map((box) => box.at.x)).toEqual([
      50, 35
    ]);
    // The whole line covered evenly: it keeps its first choice; covered more at one end, it goes to the other.
    expect(
      placeAttackBoxes([{ ...spot, share: 0.65 }], identity, size, [{ height: 40, width: 200, x: -50, y: -20 }])[0]?.at
    ).toEqual({ x: 65, y: 0 });
    expect(
      placeAttackBoxes([spot], identity, size, [
        { height: 40, width: 200, x: -50, y: -20 },
        { height: 40, width: 80, x: -10, y: -20 }
      ])[0]?.at
    ).toEqual({ x: 75, y: 0 });
  });

  it("sizes a box by its figure and flag, and adds the chance row at the deepest zoom", () => {
    const metrics = markerMetrics(14);
    const one = attackBoxSize(forecast({ attack: 4 }), "attack", metrics);
    expect(one.height).toBe(metrics.compact.row);
    expect(attackBoxSize(forecast({ attack: 123 }), "attack", metrics).width).toBeGreaterThan(one.width);
    const both = attackBoxSize(forecast({ attack: 4 }), "chance", metrics);
    expect(both.height).toBe(2 * metrics.compact.row + 2);
    expect(both.width).toBeGreaterThan(one.width);
    // A line that joins a fight has no chance row.
    const join: LineForecast = { attack: 4, count: 1, factionId: republic, to: castile };
    expect(attackBoxSize(join, "chance", metrics)).toEqual(one);
  });

  it("names the line", () => {
    expect(describeAttackLine(scenario, forecast())).toBe(
      "2 units attacking Castilla y León, attack 42. Unlikely: 25% chance to take it"
    );
    expect(describeAttackLine(scenario, forecast({ band: "impossible", chance: 0, count: 1 }))).toBe(
      "1 unit attacking Castilla y León, attack 42. No chance: 0% chance to take it"
    );
    const plain: LineForecast = { attack: 42, chance: 0.25, count: 2, factionId: republic, to: castile };
    expect(describeAttackLine(scenario, plain)).toBe(
      "2 units attacking Castilla y León, attack 42. 25% chance to take it"
    );
  });
});

describe("the attack box", () => {
  const spot = { at: { x: 100, y: 100 }, forecast: forecast({ attack: 17, chance: 0.75, band: "likely" }), key: "a" };
  const far = { at: { x: 5000, y: 100 }, forecast: forecast(), key: "far" };
  const above = { at: { x: 100, y: -500 }, forecast: forecast(), key: "above" };
  const props = {
    faction: () => scenario.factions[0]!,
    metrics: markerMetrics(14),
    boxes: [spot, far, above],
    viewport: { height: 400, width: 400 }
  };

  it("draws nothing while zoomed out, or with no attack", () => {
    const { container } = render(<AttackBoxLayer {...props} rows="none" />);
    expect(container.innerHTML).toBe("");
    cleanup();
    expect(render(<AttackBoxLayer {...props} boxes={[]} rows="attack" />).container.innerHTML).toBe("");
  });

  it("prints the line's attack with its side's flag, and only boxes on screen", () => {
    render(<AttackBoxLayer {...props} rows="attack" />);
    const box = document.querySelector<HTMLElement>(".attack-box")!;
    expect(box).toHaveAttribute("data-forecast-band", "likely");
    expect(box.querySelectorAll(".attack-box-row")).toHaveLength(1);
    expect(box.textContent).toBe("17");
    expect(box.querySelector(".flag")).not.toBeNull();
    expect(document.querySelectorAll(".attack-box")).toHaveLength(1);
  });

  it("adds the chance at the deepest zoom, edged in its band's colour", () => {
    render(<AttackBoxLayer {...props} bandColour={() => "hsla(140, 38%, 28%, 1)"} rows="chance" />);
    const rows = document.querySelectorAll<HTMLElement>(".attack-box .attack-box-row");
    expect([...rows].map((row) => row.textContent)).toEqual(["17", "75%"]);
    expect(rows[1]?.style.getPropertyValue("--faction-color")).toBe("hsla(140, 38%, 28%, 1)");
    cleanup();
    render(<AttackBoxLayer {...props} bandColour={() => undefined} rows="chance" />);
    expect(document.querySelector<HTMLElement>(".attack-box-chance")?.style.getPropertyValue("--faction-color")).toBe(
      ""
    );
    cleanup();
    // Joining a fight: the attack alone, even at the deepest zoom.
    render(
      <AttackBoxLayer
        {...props}
        boxes={[
          { at: { x: 100, y: 100 }, forecast: { attack: 9, count: 1, factionId: republic, to: castile }, key: "join" }
        ]}
        rows="chance"
      />
    );
    expect(document.querySelectorAll(".attack-box .attack-box-row")).toHaveLength(1);
  });

  it("is hidden from assistive technology, since its line says the same", () => {
    render(<AttackBoxLayer {...props} rows="chance" />);
    expect(document.querySelector(".attack-box-layer")).toHaveAttribute("aria-hidden", "true");
    const box = document.querySelector(".attack-box")!;
    expect(box).not.toHaveAttribute("role");
    expect(box).not.toHaveAttribute("aria-label");
    expect(screen.queryAllByRole("img")).toEqual([]);
  });
});

describe("attack lines", () => {
  const view: MapView = { ...staticMapView, plannedAirMissions: [support], plannedOrders: moves };
  const routes = groupRoutes(moves, [], scenario, start);
  const lines = lineForecasts(scenario, start, routes, placeForecasts(scenario, start, planned), bands());
  const draw = (withBands: boolean) =>
    render(
      <svg>
        <RouteLayer
          anchor={(id) => ({ x: id.length * 10, y: 0 })}
          factionColor={() => "hsla(5, 48%, 47%, 1)"}
          forecast={{
            ...(withBands ? { bands: bands() } : {}),
            describe: (line) => describeAttackLine(scenario, line),
            lines: withBands
              ? lines
              : lineForecasts(scenario, start, routes, placeForecasts(scenario, start, planned), undefined)
          }}
          game={start}
          scenario={scenario}
          unit={1}
          view={view}
        />
      </svg>
    );

  it("colours each attack by its band, dashes it, keeps the side in the arrowhead and names it", () => {
    draw(true);
    const attacks = document.querySelectorAll<SVGGElement>(".map-attack-routes .map-route");
    expect(attacks).toHaveLength(2);
    const band = forecastBand(lines.values().next().value!.chance!, bands());
    for (const line of attacks) {
      expect(line).toHaveAttribute("data-forecast-band", band);
      expect(line.style.getPropertyValue("--route-color")).toBe(bands().colours[band]);
      expect(line.querySelector(".map-route-line")).toHaveAttribute("stroke-dasharray", bandDashes[band].join(" "));
      expect(line.querySelector(".map-route-head")).toHaveAttribute("data-faction-head", "");
    }
    // Named once each, in one group a screen reader can skip.
    const group = screen.getByRole("group", { name: t("shell.map.plannedAttacks") });
    expect(within(group).getAllByRole("img", { name: /attacking Castilla y León/u })).toHaveLength(2);
    expect(screen.getAllByRole("img", { name: /attacking Castilla y León/u })).toHaveLength(2);
    // The other moves keep the route colour and the plain dash, out of the spoken page.
    const others = document.querySelectorAll<SVGGElement>('.map-routes[aria-hidden="true"] .map-route');
    expect(others).toHaveLength(2);
    for (const other of others) {
      expect(other).not.toHaveAttribute("data-forecast-band");
      expect(other.querySelector(".map-route-line")).toHaveAttribute("stroke-dasharray", "7 4");
    }
  });

  it("keeps the route colour without the scenario's bands, but still names the attack", () => {
    draw(false);
    const attacks = document.querySelectorAll<SVGGElement>(".map-attack-routes .map-route");
    expect(attacks).toHaveLength(2);
    for (const line of attacks) {
      expect(line).not.toHaveAttribute("data-forecast-band");
      expect(line.style.getPropertyValue("--route-color")).toBe("");
      expect(line.querySelector(".map-route-line")).toHaveAttribute("stroke-dasharray", "7 4");
    }
    expect(screen.getAllByRole("img", { name: /attacking Castilla y León, attack \d+\. \d+% chance/u })).toHaveLength(
      2
    );
  });
});

describe("the legend", () => {
  const attacking: MapView = { ...staticMapView, plannedAirMissions: [support], plannedOrders: moves };

  it("lists the four bands, by name, while an attack is planned", () => {
    expect(legendEntries(scenario, start, attacking)).toEqual(
      expect.arrayContaining(["forecast-impossible", "forecast-unlikely", "forecast-even", "forecast-likely"])
    );
    render(<MapLegend game={start} inCard scenario={scenario} view={attacking} />);
    const texts = within(screen.getByRole("list"))
      .getAllByRole("listitem")
      .map((entry) => entry.textContent);
    expect(texts).toEqual(
      expect.arrayContaining([
        "Attack with no chance to take the place (0%)",
        "Attack unlikely to take the place (below 30%)",
        "Attack with an even chance to take the place (30% to 70%)",
        "Attack likely to take the place (70% or more)"
      ])
    );
    const swatch = document.querySelector('.legend-band[data-forecast-band="likely"] line');
    expect(swatch).toHaveAttribute("stroke", bands().colours.likely);
    expect(swatch).toHaveAttribute("stroke-dasharray", bandDashes.likely.join(" "));
    expect(document.querySelector('.legend-band[data-forecast-band="impossible"] line')).toHaveAttribute(
      "stroke-linecap",
      "round"
    );
  });

  it("leaves them out with no attack planned, with the order lines off, or without bands", () => {
    const entries = (view: MapView, layers = defaultLayers, board = scenario) =>
      legendEntries(board, initialGameState(board), view, layers).filter((entry) => entry.startsWith("forecast-"));
    expect(entries({ ...staticMapView, plannedOrders: [ownPlace] })).toEqual([]);
    expect(entries(attacking, ["battles"])).toEqual([]);
    const board = tiny();
    expect(board.theme).toBeUndefined();
    expect(entries(attacking, defaultLayers, board)).toEqual([]);
  });

  it("words each band with the scenario's thresholds", () => {
    expect(forecastBands.map((band) => bandLegend(band, { evenFrom: 0.25, likelyFrom: 0.8 }))).toEqual([
      "Attack with no chance to take the place (0%)",
      "Attack unlikely to take the place (below 25%)",
      "Attack with an even chance to take the place (25% to 80%)",
      "Attack likely to take the place (80% or more)"
    ]);
  });
});

describe("the bands in the scenario", () => {
  const good = {
    colours: {
      even: "hsla(34, 80%, 34%, 1)",
      impossible: "hsla(25, 14%, 30%, 1)",
      likely: "hsla(140, 38%, 28%, 1)",
      unlikely: "hsla(4, 58%, 38%, 1)"
    },
    evenFrom: 0.3,
    likelyFrom: 0.7
  };

  it("takes two thresholds in order and a colour for each band", () => {
    expect(forecastBandsSchema.safeParse(good).success).toBe(true);
    expect(forecastBandsSchema.safeParse({ ...good, evenFrom: 0.7 }).success).toBe(false);
    expect(forecastBandsSchema.safeParse({ ...good, evenFrom: 0 }).success).toBe(false);
    // The order of the thresholds: even must start above 0 and below likely.
    const refused = (bands: unknown): readonly string[] =>
      forecastBandsSchema.safeParse(bands).error?.issues.map((issue) => issue.message) ?? [];
    const order = ["evenFrom must be above 0 and below likelyFrom."];
    expect(refused({ ...good, evenFrom: 0.7 })).toEqual(order);
    expect(refused({ ...good, evenFrom: 0.8 })).toEqual(order);
    expect(refused({ ...good, evenFrom: 0 })).toEqual(order);
    expect(refused({ ...good, evenFrom: -0.1 })).not.toEqual([]);
    expect(forecastBandsSchema.safeParse({ ...good, likelyFrom: 1.2 }).success).toBe(false);
    expect(forecastBandsSchema.safeParse({ ...good, colours: { ...good.colours, likely: "green" } }).success).toBe(
      false
    );
    const three = { even: good.colours.even, likely: good.colours.likely, unlikely: good.colours.unlikely };
    expect(forecastBandsSchema.safeParse({ ...good, colours: three }).success).toBe(false);
    expect(forecastBandsSchema.safeParse({ ...good, smooth: true }).success).toBe(false);
  });

  it("sits in the theme, optional, and both shipped scenarios fill it", () => {
    const ui = shippedRegistry().require(spainId).scenario.theme?.ui;
    expect(themeSchema.safeParse({ ui }).success).toBe(true);
    expect(themeSchema.safeParse({ forecastBands: good, ui }).success).toBe(true);
    for (const id of [spainId, "third-coalition-1805" as ScenarioId]) {
      const found = shippedRegistry().require(id).scenario.theme?.forecastBands;
      expect(found, id).toBeDefined();
      expect(found?.evenFrom, id).toBe(0.3);
      expect(found?.likelyFrom, id).toBe(0.7);
    }
  });
});

describe("on the map", () => {
  async function renderSpain(view: MapView, width = 1280, height = 704) {
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(width);
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(height);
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

  it("shows the boxes from the district names' zoom, and their chance, the same on both, at the deepest", async () => {
    await renderSpain({ ...staticMapView, plannedAirMissions: [support], plannedOrders: moves });
    const surface = document.querySelector<HTMLElement>(".map-surface")!;
    const level = (): string | undefined => surface.dataset["semanticLevel"];
    expect(level()).toBe("overview");
    expect(document.querySelectorAll(".attack-box")).toHaveLength(0);
    expect(document.querySelectorAll(".map-attack-routes .map-route")).toHaveLength(2);
    while (level() === "overview") fireEvent.keyDown(surface, { key: "+" });
    // Boxes for the two attack lines (when on screen), none for the move home or into the empty place.
    const boxes = (): HTMLElement[] => [...document.querySelectorAll<HTMLElement>(".attack-box")];
    expect(boxes().length).toBeGreaterThan(0);
    for (const box of boxes()) expect(box.querySelectorAll(".attack-box-row")).toHaveLength(1);
    for (let press = 0; press < 60; press += 1) fireEvent.keyDown(surface, { key: "+" });
    const chance = placeForecasts(scenario, start, planned).get(placeKey(republic, castile))!.chance!;
    for (const box of boxes())
      expect(box.querySelector(".attack-box-chance")?.textContent).toBe(`${String(Math.round(chance * 100))}%`);
    // Each attack is said once, by its line in the "Planned attacks" group, never again by its box.
    expect(document.querySelector(".attack-box-layer")).toHaveAttribute("aria-hidden", "true");
    const said = new RegExp(
      `attacking Castilla y León, attack \\d+\\. Unlikely: ${String(Math.round(chance * 100))}% chance to take it$`,
      "u"
    );
    expect(
      within(screen.getByRole("group", { name: t("shell.map.plannedAttacks") })).getAllByRole("img", { name: said })
    ).toHaveLength(2);
    expect(
      screen
        .getAllByRole("img", { name: /Castilla y León/u })
        .filter((element) => !element.closest(".map-attack-routes"))
    ).toEqual([]);
  });

  it("draws no box and no attack line with nothing planned", async () => {
    await renderSpain(staticMapView);
    const surface = document.querySelector<HTMLElement>(".map-surface")!;
    for (let press = 0; press < 60; press += 1) fireEvent.keyDown(surface, { key: "+" });
    expect(document.querySelector(".attack-box, .map-attack-routes")).toBeNull();
  });
});
