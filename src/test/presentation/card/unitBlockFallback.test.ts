import { capitalOf } from "../../../main/engine/lookup";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ForceOffer } from "../../../main/engine/actions";
import { initialGameState } from "../../../main/engine/resolution";
import type { SubTerritoryId, UnitId } from "../../../main/engine/types";
import { faction, spainWithAir, territory, testGame } from "../../support/support";
import { draftOf } from "../../support/drafts";
import type { PlanningSession } from "../../../main/state/planning";

// The answers of the force, the move and the reach, one at a time.

const forces = vi.hoisted(() => ({ list: [] as unknown[] }));
const asked = vi.hoisted(() => ({ destinations: vi.fn(), reach: vi.fn() }));

vi.mock("../../../main/engine/actions", async (original) => ({
  ...(await original<object>()),
  destinations: asked.destinations
}));
vi.mock("../../../main/engine/network/reach", () => ({ reachFor: asked.reach }));
vi.mock("../../../main/state/planning/offers", async (original) => ({
  ...(await original<object>()),
  placeForces: () => forces.list
}));

const { forceBlocks } = await import("../../../main/state/planning/blocks");

const scenario = spainWithAir();
const madrid = territory("madrid");
const valencia = territory("valencia");
const madridUnits = Object.values(initialGameState(scenario).units)
  .filter((each) => each.factionId === faction("republic") && each.territoryId === madrid)
  .map((each) => each.id);
const [first, ...rest] = madridUnits as [UnitId, ...UnitId[]];

function session(): PlanningSession {
  const state = initialGameState(scenario);
  return {
    draft: draftOf({ selectedTerritoryId: valencia, selectedUnitIds: [] }),
    factionId: faction("republic"),
    game: { assignments: {}, history: [], ready: [], scenarioId: scenario.id, gameId: testGame, state: { ...state } },
    phase: "planning"
  };
}

const force = (availability: ForceOffer["availability"]): ForceOffer => ({
  availability,
  from: madrid,
  routes: [],
  unitIds: [first]
});

beforeEach(() => {
  asked.destinations.mockReset().mockReturnValue([]);
  asked.reach.mockReset().mockReturnValue(new Map());
});

describe("a unit the move and the reach have no refusal for", () => {
  it("is not blocked when its force has none either", () => {
    forces.list = [force({ ok: true })];
    expect(forceBlocks(scenario, session(), valencia).has(rest[0] as UnitId)).toBe(false);
    // The reach said it can go, so there is nothing to say either.
    asked.reach.mockReturnValue(new Map([[valencia, { mode: "march", ok: true, path: [] }]]));
    expect(forceBlocks(scenario, session(), valencia).size).toBe(0);
  });

  it("is blocked by the force's own refusal when it has one", () => {
    forces.list = [force({ ok: false, refusal: { code: "port-full" } })];
    const blocked = forceBlocks(scenario, session(), valencia);
    expect(blocked.get(rest[0] as UnitId)).toEqual({ code: "port-full" });
    expect(blocked.has(first)).toBe(false);
  });

  it("is asked about once for a place, not once for each unit left out", () => {
    forces.list = [force({ ok: true })];
    forceBlocks(scenario, session(), valencia);
    const left = Object.values(initialGameState(scenario).units).filter(
      (each) => each.factionId === faction("republic") && each.territoryId !== valencia
    );
    const places = new Set(left.map((each) => each.territoryId)).size;
    expect(left.length).toBeGreaterThan(places);
    expect(asked.destinations.mock.calls.length).toBeLessThanOrEqual(places);
    expect(asked.reach.mock.calls.length).toBeLessThanOrEqual(places);
  });

  it("takes the reach's reason when the move gives none, and keeps the trains' places from going below nothing", () => {
    forces.list = [force({ ok: true })];
    asked.reach.mockReturnValue(
      new Map([[valencia, { ok: false, reasons: [{ code: "too-far", refusal: { code: "out-of-reach" } }] }]])
    );
    expect(forceBlocks(scenario, session(), valencia).get(rest[0] as UnitId)).toEqual({ code: "out-of-reach" });
    const boarding = capitalOf(scenario, madrid) as SubTerritoryId;
    forces.list = [{ ...force({ ok: true }), unitIds: madridUnits.slice(0, 3) }];
    asked.destinations.mockReturnValue([
      {
        availability: { ok: false, refusal: { boarding, code: "rail-full", left: 1, places: 1 } },
        routes: [],
        to: valencia
      }
    ]);
    expect(forceBlocks(scenario, session(), valencia).get(madridUnits[3] as UnitId)).toMatchObject({
      code: "rail-full",
      left: 0,
      places: 0
    });
  });
});
