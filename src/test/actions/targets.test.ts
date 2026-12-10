// Where units can go and by which routes, who can reach a place, and one
// estimate for everything sent there.
import { describe, expect, it } from "vitest";
import { forcesFor, moveOrdersAlong, operationOn, targetsFor, type TargetOffer } from "../../main/engine/actions";
import { heldBackRefusal } from "../../main/engine/actions/routes";
import { estimateAttack } from "../../main/engine/combat";
import { type MoveRoute, routeOffers } from "../../main/engine/movement/routes";
import { judgePlannedMoves, routesOfMoves } from "../../main/engine/movement/transit";
import { initialGameState } from "../../main/engine/resolution";
import type {
  FactionId,
  GameState,
  MoveOrder,
  Order,
  Scenario,
  ScenarioId,
  SubTerritoryId,
  TerritoryId,
  UnitId,
  UnitState,
  WeatherId
} from "../../main/engine/types";
import { validateOrder } from "../../main/engine/validation";
import { faction, shippedRegistry, spainWithAir, territory, tiny, unit } from "../support/support";
import { spainMidGame } from "./sweep";

const scenario = spainWithAir();
const start = initialGameState(scenario);
const republic = faction("republic");
const north = faction("north");
const madrid = territory("madrid");
const europe = (): Scenario => shippedRegistry().require("third-coalition-1805" as ScenarioId).scenario;

function groundIn(
  state: GameState,
  factionId: FactionId,
  territoryId: TerritoryId,
  world: Scenario = scenario
): readonly UnitId[] {
  return Object.values(state.units)
    .filter(
      (each) =>
        each.factionId === factionId &&
        each.territoryId === territoryId &&
        world.index.unitTypes.get((world.index.units.get(each.id) ?? state.raised[each.id])?.type ?? ("" as never))
          ?.kind !== "air"
    )
    .map((each) => each.id);
}

function placed(state: GameState, ids: readonly string[], territoryId: TerritoryId): GameState {
  const units: Record<string, UnitState> = { ...state.units };
  for (const id of ids) {
    const moved: UnitState = { ...state.units[unit(id)]!, territoryId };
    delete (moved as { subTerritoryId?: unknown }).subTerritoryId;
    delete (moved as { cityId?: unknown }).cityId;
    units[id] = moved;
  }
  return { ...state, units };
}

function target(offers: readonly TargetOffer[], territoryId: TerritoryId): TargetOffer | undefined {
  return offers.find((offer) => offer.target.kind === "territory" && offer.target.territoryId === territoryId);
}

describe("move targets", () => {
  it("offer the game's own route first, then one per other mode, only for a real choice", () => {
    let alternatives = 0;
    const state = spainMidGame();
    for (const { id } of scenario.factions) {
      for (const each of Object.values(state.units).filter((other) => other.factionId === id)) {
        const from = each.territoryId;
        const unitIds = [each.id];
        const offered = routeOffers(scenario, state, id, from, unitIds, []).routes;
        for (const offer of targetsFor(scenario, state, id, { from, kind: "move", unitIds }, [])) {
          if (offer.target.kind !== "territory" || !offer.availability.ok) continue;
          // An aircraft's rebase flies straight there: no route.
          if (offer.relation === "rebase") {
            expect(offer.routes).toEqual([]);
            continue;
          }
          const [best, ...others] = offer.routes;
          expect(best?.route).toEqual(offered.get(offer.target.territoryId));
          expect(offer.routes.every((choice) => choice.modeId === choice.route.mode)).toBe(true);
          expect(new Set(offer.routes.map((choice) => choice.modeId)).size).toBe(offer.routes.length);
          if (best?.route.shape === "step") expect(others).toEqual([]);
          alternatives += others.length;
        }
      }
    }
    expect(alternatives).toBeGreaterThan(0);
  });

  it("say whether a move attacks, reinforces or joins a battle", () => {
    const offers = targetsFor(
      scenario,
      start,
      republic,
      { from: madrid, kind: "move", unitIds: groundIn(start, republic, madrid) },
      []
    );
    expect(target(offers, territory("castilla-y-leon"))?.relation).toBe("attack");
    expect(target(offers, territory("castilla-la-mancha"))?.relation).toBe("reinforce");
    expect(target(offers, territory("extremadura"))?.relation).toBe("join-battle");
    // Units that don't stand there, or aren't the faction's, go nowhere from there.
    expect(
      targetsFor(
        scenario,
        start,
        republic,
        { from: territory("castilla-la-mancha"), kind: "move", unitIds: [unit("rep-wad-ras-1")] },
        []
      )
    ).toEqual([]);
    expect(
      targetsFor(
        scenario,
        start,
        republic,
        { from: territory("castilla-y-leon"), kind: "move", unitIds: [unit("north-san-marcial-22")] },
        []
      )
    ).toEqual([]);
  });

  it("list a destination only full trains keep the units from, refused", () => {
    const galicia = territory("galicia");
    const state = placed(start, ["north-san-marcial-22", "north-san-quintin-25"], galicia);
    const pair = [unit("north-zamora-29"), unit("north-san-marcial-22")];
    const boarding = scenario.index.territories.get(galicia)?.capitalSubTerritoryId;
    // A place only a train from Galicia reaches: two units fill its two places.
    const onlyByRail = targetsFor(scenario, state, north, { from: galicia, kind: "move", unitIds: pair }, []).find(
      (offer) => offer.routes.length > 0 && offer.routes.every((choice) => choice.route.rail?.boarding === boarding)
    );
    const route = onlyByRail?.routes[0]?.route;
    expect(route).toBeDefined();
    const planned = moveOrdersAlong(north, pair, route!);
    const last = target(
      targetsFor(
        scenario,
        state,
        north,
        { from: galicia, kind: "move", unitIds: [unit("north-san-quintin-25")] },
        planned
      ),
      route!.to
    );
    expect(last).toMatchObject({
      availability: { ok: false, refusal: { boarding, code: "rail-full", left: 0, places: 1 } },
      routes: []
    });
    // Target first, the units of Galicia are a force only as many as the trains take.
    const force = forcesFor(scenario, state, north, route!.to, planned.slice(0, 1)).find(
      (each) => each.from === galicia
    );
    expect(force?.availability.ok).toBe(true);
    expect(force?.unitIds.length).toBe(2);
  });

  it("drop a way the reveal would hold back beside the plan, and say why when none is left", () => {
    const world = europe();
    const state = initialGameState(world);
    // A unit that marches alone, and another planned along the same legs: they would leave as one, slower, army.
    const found = (():
      | { readonly factionId: FactionId; readonly route: MoveRoute; readonly slow: UnitId; readonly unitId: UnitId }
      | undefined => {
      for (const each of Object.values(state.units)) {
        const marching = targetsFor(
          world,
          state,
          each.factionId,
          { from: each.territoryId, kind: "move", unitIds: [each.id] },
          []
        ).find((offer) => offer.routes.length === 1 && offer.routes[0]?.route.shape === "march");
        const route = marching?.routes[0]?.route;
        if (route === undefined) continue;
        for (const slow of groundIn(state, each.factionId, each.territoryId, world).filter(
          (other) => other !== each.id
        )) {
          const both = moveOrdersAlong(each.factionId, [slow, each.id], route);
          if (judgePlannedMoves(world, state, both).some(({ cause }) => cause !== undefined))
            return { factionId: each.factionId, route, slow, unitId: each.id };
        }
      }
      return undefined;
    })();
    expect(found).toBeDefined();
    const { factionId, route, slow, unitId } = found!;
    const planned = moveOrdersAlong(factionId, [slow], route);
    const after = target(
      targetsFor(world, state, factionId, { from: route.from, kind: "move", unitIds: [unitId] }, planned),
      route.to
    );
    expect(after).toMatchObject({ availability: { ok: false, refusal: { code: "out-of-reach" } }, routes: [] });
  });

  it("are one step to each legal neighbour under single-step movement", () => {
    const world = tiny();
    const state = initialGameState(world);
    const offers = targetsFor(
      world,
      state,
      faction("red"),
      { from: territory("westfold"), kind: "move", unitIds: [unit("red-guard")] },
      []
    );
    expect(offers.length).toBeGreaterThan(0);
    for (const offer of offers) {
      expect(offer.routes.map((choice) => choice.route.steps)).toEqual([1]);
      expect(
        validateOrder(world, state, moveOrdersAlong(faction("red"), [unit("red-guard")], offer.routes[0]!.route)[0]!).ok
      ).toBe(true);
    }
    expect(
      targetsFor(world, state, faction("red"), { from: territory("westfold"), kind: "move", unitIds: [] }, [])
    ).toEqual([]);
  });

  it("name every reason the reveal holds an army back", () => {
    const shortage = { boarding: "madrid" as SubTerritoryId, left: 1, places: 3 };
    expect([
      heldBackRefusal({ reason: "allowance" }),
      heldBackRefusal({ rail: shortage, reason: "rail-full" }),
      heldBackRefusal({ reason: "port-landings" }),
      heldBackRefusal({ reason: "amphibious-lane" }),
      heldBackRefusal({ reason: "cannot-fight" })
    ]).toEqual([
      { code: "out-of-reach" },
      { code: "rail-full", ...shortage },
      { code: "port-full" },
      { code: "lane-used" },
      { code: "cannot-fight-alone" }
    ]);
  });
});

describe("withdraw targets", () => {
  it("are the neighbours held whole the units' districts lead to", () => {
    const asturias = territory("asturias");
    const offers = targetsFor(
      scenario,
      start,
      republic,
      { from: asturias, kind: "withdraw", unitIds: [unit("rep-asturian-militia")] },
      []
    );
    expect(offers.length).toBeGreaterThan(0);
    for (const offer of offers) {
      expect(offer).toMatchObject({ availability: { ok: true }, relation: "withdraw", routes: [] });
      if (offer.target.kind === "territory")
        expect(
          validateOrder(scenario, start, {
            factionId: republic,
            from: asturias,
            kind: "withdraw",
            to: offer.target.territoryId,
            unitId: unit("rep-asturian-militia")
          }).ok
        ).toBe(true);
    }
    expect(targetsFor(scenario, start, republic, { from: asturias, kind: "withdraw", unitIds: [] }, [])).toEqual([]);
    // A unit not there can't go with them.
    expect(
      targetsFor(
        scenario,
        start,
        republic,
        { from: asturias, kind: "withdraw", unitIds: [unit("rep-asturian-militia"), unit("rep-wad-ras-1")] },
        []
      )
    ).toEqual([]);
  });
});

describe("mission targets", () => {
  const fly = (
    state: GameState,
    unitId: string,
    mission: "patrol" | "raid" | "support" | "recon",
    planned: readonly Order[] = []
  ): readonly TargetOffer[] =>
    targetsFor(scenario, state, republic, { kind: "fly", mission, unitId: unit(unitId) }, planned);

  it("are in range, nearest first; a raid targets districts another side holds", () => {
    const raids = fly(start, "rep-breguet-bombers", "raid");
    expect(raids.length).toBeGreaterThan(0);
    expect(
      raids.every(
        (offer) => offer.target.kind === "district" && offer.relation === "mission" && offer.routes.length === 0
      )
    ).toBe(true);
    expect(
      raids.every(
        (offer) =>
          offer.target.kind === "district" && start.subTerritories[offer.target.subTerritoryId]?.holder !== republic
      )
    ).toBe(true);
    const support = fly(start, "rep-breguet-bombers", "support");
    expect(support[0]?.target).toEqual({ kind: "territory", territoryId: madrid });
    expect(fly(start, "rep-catalan-recon", "support")).toEqual([]);
  });

  it("refuse Air Support over a battle that has the most aircraft that count", () => {
    const over = territory("castilla-y-leon");
    const planned: readonly Order[] = ["rep-breguet-bombers", "rep-catalan-recon"].map((id): Order => ({
      factionId: republic,
      kind: "air-mission",
      mission: { kind: "support", territoryId: over },
      unitId: unit(id)
    }));
    expect(target(fly(start, "rep-ni52-fighters", "support", planned), over)?.availability).toEqual({
      ok: false,
      refusal: { code: "support-full", max: 2 }
    });
    expect(target(fly(start, "rep-ni52-fighters", "support", planned.slice(0, 1)), over)?.availability.ok).toBe(true);
  });

  it("are refused while the aircraft is grounded, and none for another side's aircraft", () => {
    const zones = Object.fromEntries((scenario.weather?.zones ?? []).map((zone) => [zone.id, "rain" as WeatherId]));
    const rained: GameState = { ...start, weather: { outcomes: zones, roll: 15 } };
    const offers = fly(rained, "rep-catalan-recon", "recon");
    expect(offers.length).toBeGreaterThan(0);
    expect(
      offers.every((offer) => !offer.availability.ok && offer.availability.refusal.code === "grounded-by-weather")
    ).toBe(true);
    expect(fly(start, "north-leon-recon", "recon")).toEqual([]);
  });
});

describe("forces for a target", () => {
  const leon = territory("castilla-y-leon");

  it("are the units of each territory that can reach it together, with their routes", () => {
    const forces = forcesFor(scenario, start, republic, leon, []);
    expect(forces.map((force) => force.from)).toContain(madrid);
    for (const force of forces.filter((each) => each.availability.ok)) {
      expect(force.routes.length).toBeGreaterThan(0);
      for (const order of moveOrdersAlong(republic, force.unitIds, force.routes[0]!.route))
        expect(validateOrder(scenario, start, order).ok).toBe(true);
    }
    expect(forces.map((force) => force.from)).not.toContain(leon);
  });

  it("leave out a demoralized unit that can't attack, and keep the rest", () => {
    const state: GameState = {
      ...start,
      units: {
        ...start.units,
        [unit("rep-wad-ras-1")]: {
          ...start.units[unit("rep-wad-ras-1")]!,
          morale: { demoralized: true, quietTurns: 0 }
        }
      }
    };
    const force = forcesFor(scenario, state, republic, leon, []).find((each) => each.from === madrid);
    expect(force?.availability.ok).toBe(true);
    expect(force?.unitIds).not.toContain("rep-wad-ras-1");
    expect(force?.unitIds).toContain("rep-covadonga-4");
    // To its own side's ground the demoralized unit goes too.
    const home = forcesFor(scenario, state, republic, territory("castilla-la-mancha"), []).find(
      (each) => each.from === madrid
    );
    expect(home?.unitIds).toContain("rep-wad-ras-1");
  });
});

describe("the operation on a target", () => {
  const leon = territory("castilla-y-leon");
  const fromMadrid = (ids: readonly string[], to: TerritoryId = leon): readonly MoveOrder[] =>
    ids.map((id): MoveOrder => ({ factionId: republic, from: madrid, kind: "move", to, unitId: unit(id) }));

  it("counts every unit already ordered there and the proposal, with one estimate", () => {
    const planned = fromMadrid(["rep-wad-ras-1", "rep-covadonga-4"]);
    const extra = fromMadrid(["rep-madrid-security"]);
    const support: Order = {
      factionId: republic,
      kind: "air-mission",
      mission: { kind: "support", territoryId: leon },
      unitId: unit("rep-breguet-bombers")
    };
    const operation = operationOn(scenario, start, republic, leon, [...planned, support], extra);
    const moves = [...planned, ...extra];
    expect(operation?.unitIds).toEqual(["rep-wad-ras-1", "rep-covadonga-4", "rep-madrid-security"]);
    expect(operation?.aircraftIds).toEqual(["rep-breguet-bombers"]);
    expect(operation?.estimate).toEqual(
      estimateAttack(
        scenario,
        start,
        republic,
        moves.map((move) => move.unitId),
        leon,
        [unit("rep-breguet-bombers")],
        routesOfMoves(scenario, start, moves)
      )
    );
    expect(operation?.estimate.kind).toBe("battle");
  });

  it("drops a unit the proposal sends elsewhere, and is undefined when nothing is sent", () => {
    const planned = fromMadrid(["rep-wad-ras-1", "rep-covadonga-4"]);
    const elsewhere = fromMadrid(["rep-covadonga-4"], territory("castilla-la-mancha"));
    expect(operationOn(scenario, start, republic, leon, planned, elsewhere)?.unitIds).toEqual(["rep-wad-ras-1"]);
    expect(operationOn(scenario, start, republic, leon, [], [])).toBeUndefined();
    const onlyAir: Order = {
      factionId: republic,
      kind: "air-mission",
      mission: { kind: "support", territoryId: leon },
      unitId: unit("rep-breguet-bombers")
    };
    expect(operationOn(scenario, start, republic, leon, [onlyAir])).toBeUndefined();
    // Another side's orders, and units not on the board, are not counted.
    const strangers: readonly Order[] = [
      { factionId: north, from: leon, kind: "move", to: madrid, unitId: unit("north-san-marcial-22") },
      { factionId: republic, from: madrid, kind: "move", to: leon, unitId: unit("nobody") }
    ];
    expect(operationOn(scenario, start, republic, leon, strangers)).toBeUndefined();
  });

  it("is a reinforcement into the faction's own ground, counting a withdrawal there", () => {
    const home = territory("castilla-la-mancha");
    const withdrawal: Order = {
      factionId: republic,
      from: territory("extremadura"),
      kind: "withdraw",
      to: home,
      unitId: unit("rep-castilla-3")
    };
    const operation = operationOn(scenario, start, republic, home, [
      ...fromMadrid(["rep-wad-ras-1"], home),
      withdrawal
    ]);
    expect(operation).toMatchObject({
      estimate: { kind: "reinforcement" },
      unitIds: ["rep-wad-ras-1", "rep-castilla-3"]
    });
  });
});
