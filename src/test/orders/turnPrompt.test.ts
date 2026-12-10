// @vitest-environment jsdom
// The first prompt: the one place that most needs the player on turn 1.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { initialGameState } from "../../main/engine/resolution";
import type { GameState, MoveOrder, Order, ScenarioId, UnitId } from "../../main/engine/types";
import { linePlace, ringRect } from "../../main/map/GuideRing";
import { homeRect } from "../../main/map/homeFrame";
import { prepareGeometry } from "../../main/map/markup";
import { turnPrompt } from "../../main/presentation/orders/turnPrompt";
import { faction, shippedRegistry, spainId, territory } from "../support/support";

const registry = shippedRegistry();
const spain = registry.require(spainId).scenario;
const europe = registry.require("third-coalition-1805" as ScenarioId).scenario;
const none = new Set<UnitId>();
const start = initialGameState(spain);

const placeOf = (
  side: string,
  planned: readonly Order[] = [],
  dugIn: ReadonlySet<UnitId> = none,
  dismissed = false,
  state: GameState = start
) => {
  const step = turnPrompt(spain, state, faction(side), planned, dugIn, dismissed);
  return step?.target.territoryId;
};

describe("turnPrompt", () => {
  // The South's main army stands in contested Andalucía, where it fights without orders and Still to do skips it; its Army of Africa at Ceuta is the one force with a decision.
  it("chooses a place for each side of the 1936 start, with a reason", () => {
    const chosen = spain.factions.map((each) => [each.id, turnPrompt(spain, start, each.id, [], none, false)] as const);
    expect(chosen.map(([id, step]) => [id, step?.target.territoryId, step?.reason])).toEqual([
      ["republic", "madrid", "attack-available"],
      ["north", "castilla-y-leon", "attack-available"],
      ["south", "ceuta", "move-available"]
    ]);
    for (const [, step] of chosen)
      expect(step).toMatchObject({ doneWhen: expect.arrayContaining(["closed"]) as string[], id: "first-prompt" });
  });

  it("chooses Madrid for the Republic, with its units waiting", () => {
    const step = turnPrompt(spain, start, faction("republic"), [], none, false);
    expect(step?.target).toEqual({ kind: "place", territoryId: territory("madrid") });
    expect(step?.words.values).toMatchObject({ place: "Madrid" });
  });

  it("chooses a place for France in 1805", () => {
    const step = turnPrompt(europe, initialGameState(europe), europe.factions[0]!.id, [], none, false);
    expect(step?.target.territoryId).toBe("picardy");
  });

  it("says nothing after turn 1", () => {
    expect(placeOf("republic", [], none, false, { ...start, turnNumber: 2 })).toBeUndefined();
  });

  it("says nothing once the player dismissed it", () => {
    expect(placeOf("republic", [], none, true)).toBeUndefined();
  });

  it("says nothing once the place has orders", () => {
    const madrid = territory("madrid");
    const unitId = Object.values(start.units).find(
      (each) => each.factionId === faction("republic") && each.territoryId === madrid
    )!.id;
    const order: MoveOrder = {
      factionId: faction("republic"),
      from: madrid,
      kind: "move",
      to: territory("castilla-y-leon"),
      unitId
    };
    expect(placeOf("republic", [order])).toBeUndefined();
    expect(
      placeOf("republic", [
        {
          factionId: faction("republic"),
          kind: "recruit",
          territoryId: madrid,
          unitTypeId: spain.unitTypes.find((type) => type.recruit !== undefined)!.id
        }
      ])
    ).toBeUndefined();
  });

  it("counts a build, a replenish and a withdrawal at the place as orders, and orders elsewhere as none", () => {
    const republic = faction("republic");
    const madrid = territory("madrid");
    const unitId = Object.values(start.units).find(
      (each) => each.factionId === republic && each.territoryId === madrid
    )!.id;
    const sub = spain.index.subTerritoriesByTerritory.get(madrid)![0]!.id;
    const build: Order = {
      factionId: republic,
      kind: "build",
      project: { kind: "works", level: 1 } as never,
      subTerritoryId: sub
    };
    expect(placeOf("republic", [build])).toBeUndefined();
    expect(placeOf("republic", [{ factionId: republic, kind: "replenish", unitId }])).toBeUndefined();
    expect(
      placeOf("republic", [
        { factionId: republic, from: madrid, kind: "withdraw", to: territory("castilla-y-leon"), unitId }
      ])
    ).toBeUndefined();
    const other = Object.values(start.units).find(
      (each) => each.factionId === republic && each.territoryId !== madrid
    )!;
    expect(placeOf("republic", [{ factionId: republic, kind: "replenish", unitId: other.id }])).toBe("madrid");
  });

  it("says nothing when no force waits, and skips forces told to dig in", () => {
    const own = Object.values(start.units)
      .filter((each) => each.factionId === faction("republic"))
      .map((each) => each.id);
    expect(placeOf("republic", [], new Set(own))).toBeUndefined();
  });

  it("breaks a tie by the scenario's territory order, whatever the order of the units", () => {
    const units = Object.fromEntries(Object.entries(start.units).reverse());
    const flipped = { ...start, units } as GameState;
    for (const each of spain.factions)
      expect(turnPrompt(spain, flipped, each.id, [], none, false)?.target).toEqual(
        turnPrompt(spain, start, each.id, [], none, false)?.target
      );
  });

  it("prefers a place where more units wait, then the stronger", () => {
    const republic = faction("republic");
    const mine = Object.values(start.units).filter((each) => each.factionId === republic);
    const madrid = territory("madrid");
    const elsewhere = mine.find((each) => each.territoryId !== madrid);
    if (elsewhere === undefined) return;
    // Move every republican ground unit to one place: that place wins.
    const target = elsewhere.territoryId;
    const crowded = {
      ...start,
      units: { ...start.units, ...Object.fromEntries(mine.map((each) => [each.id, { ...each, territoryId: target }])) }
    } as GameState;
    expect(turnPrompt(spain, crowded, republic, [], none, false)?.target.territoryId).toBe(target);
  });
});

describe("the ring and its line", () => {
  const viewport = { height: 600, width: 390 };
  const overlaps = (
    a: { x: number; y: number; width: number; height: number },
    b: { x: number; y: number; width: number; height: number }
  ) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

  it("rings a marker with room, and a bare point at a finger's reach", () => {
    expect(ringRect({ height: 40, width: 100, x: 50, y: 200 })).toEqual({ height: 76, width: 146, x: 27, y: 182 });
    expect(ringRect({ height: 0, width: 0, x: 100, y: 100 })).toEqual({ height: 76, width: 76, x: 62, y: 62 });
  });

  it("puts the line above the ring, or below near the top, inside the map and clear of the ring", () => {
    for (const ring of [
      { height: 76, width: 76, x: 150, y: 300 },
      { height: 76, width: 76, x: 0, y: 10 },
      { height: 76, width: 76, x: 330, y: 500 }
    ]) {
      const place = linePlace(ring, viewport);
      const box = { height: 78, width: place.width, x: place.left, y: place.top };
      expect(overlaps(box, ring)).toBe(false);
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
      expect(box.y).toBeGreaterThanOrEqual(0);
    }
    // Over a marker above the ring, it goes below instead.
    const ring = { height: 76, width: 76, x: 150, y: 300 };
    const above = { height: 78, width: 260, x: 65, y: 212 };
    const moved = linePlace(ring, viewport, [above]);
    expect(overlaps({ height: 78, width: moved.width, x: moved.left, y: moved.top }, above)).toBe(false);
    // With nothing in the way, the first spot, above the ring.
    expect(linePlace(ring, viewport).top).toBe(212);
  });
});

describe("the ring keeps off names (fixes-51)", () => {
  const box = { height: 28, width: 70, x: 100, y: 200 };
  const covers = (
    a: { x: number; y: number; width: number; height: number },
    b: { x: number; y: number; width: number; height: number }
  ) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

  it("slides off its own place's name while it still holds the whole marker", () => {
    const name = { height: 12, width: 70, x: 100, y: 168 };
    const centred = ringRect(box);
    expect(covers(centred, name)).toBe(true);
    const slid = ringRect(box, [name]);
    expect(covers(slid, name)).toBe(false);
    expect(slid.y).toBeGreaterThan(centred.y);
    // Every corner of the marker is still inside the ellipse.
    const [cx, cy, a, b] = [slid.x + slid.width / 2, slid.y + slid.height / 2, slid.width / 2, slid.height / 2];
    for (const x of [box.x, box.x + box.width])
      for (const y of [box.y, box.y + box.height])
        expect(((x - cx) / a) ** 2 + ((y - cy) / b) ** 2).toBeLessThanOrEqual(1);
  });

  it("stays centred when there is nothing to avoid, or no room to avoid it", () => {
    expect(ringRect(box, [])).toEqual(ringRect(box));
    const everywhere = { height: 400, width: 400, x: -100, y: 0 };
    expect(ringRect(box, [everywhere])).toEqual(ringRect(box));
  });
});

describe("the opening frame", () => {
  it("includes the prompted place even when the viewer does not hold it", () => {
    const shapes = new Map([
      [territory("a"), { bounds: { height: 10, width: 10, x: 0, y: 0 } }],
      [territory("b"), { bounds: { height: 10, width: 10, x: 100, y: 0 } }]
    ]) as never;
    const game = { control: { a: { factionId: faction("republic"), kind: "controlled" } } } as never;
    const alone = homeRect(game, faction("republic"), shapes);
    const both = homeRect(game, faction("republic"), shapes, [territory("b")]);
    expect(both!.width).toBeGreaterThan(alone!.width);
  });

  const framed = (scenarioId: string, side: string, place: string) => {
    const pkg = registry.require(scenarioId as ScenarioId);
    const svg = readFileSync(pkg.map.geometryPath.replace(/^\//, ""), "utf8");
    const { shapes } = prepareGeometry(svg, pkg.map, (id) => id);
    const game = initialGameState(pkg.scenario);
    return {
      pkg,
      shapes,
      whole: homeRect(game, faction(side), shapes, [territory(place)])!,
      local: homeRect(game, faction(side), shapes, [territory(place)], pkg.map.focus)!
    };
  };

  it("centres a crowded frame on the prompted place, with its nearby ground, not all of France", () => {
    const { local, shapes, whole } = framed("third-coalition-1805", "france", "picardy");
    const place = shapes.get(territory("picardy"))!.bounds;
    expect(local.width).toBeLessThan(whole.width);
    expect(local.height).toBeLessThan(whole.height);
    expect(local.x + local.width / 2).toBeCloseTo(place.x + place.width / 2, 3);
    expect(local.y + local.height / 2).toBeCloseTo(place.y + place.height / 2, 3);
    expect(local.x).toBeLessThanOrEqual(place.x);
    expect(local.x + local.width).toBeGreaterThanOrEqual(place.x + place.width);
  });

  it("keeps Spain's whole frame, which is not crowded", () => {
    const { local, whole } = framed(spainId, "republic", "madrid");
    expect(local).toEqual(whole);
  });
});
