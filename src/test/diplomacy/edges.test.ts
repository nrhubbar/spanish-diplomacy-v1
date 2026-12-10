import { describe, expect, it } from "vitest";
import { wouldBreach, wouldBreachIntent } from "../../main/engine/diplomacy/breach";
import { declareWar } from "../../main/engine/diplomacy/pacts";
import { diplomacyOf, opaque, withDiplomacy } from "../../main/engine/diplomacy/state";
import { stance, trustOf } from "../../main/engine/diplomacy/trust";
import type { AirMissionOrder, FactionId, GameState, Intent, Order } from "../../main/engine/types";
import { territory, unit } from "../support/support";
import {
  airWorld,
  brokenIn,
  inForce,
  ledgerOf,
  north,
  pactOf,
  republic,
  south,
  start,
  submit,
  treatyOf,
  trustNow,
  turn,
  world
} from "./fixture";

const scenario = world();
const board = start(scenario);
const trustNowWith = (scene: typeof scenario, state: GameState): number =>
  trustOf(scene.diplomacy!.trust, diplomacyOf(state), republic, north);
const withIntents = (state: GameState, intents: readonly Intent[]): GameState =>
  withDiplomacy(state, { ...diplomacyOf(state), intents });
const passage = (from: FactionId, to: FactionId) => ({
  from,
  territoryIds: [territory("castilla-y-leon")],
  to,
  type: "passage" as const
});

describe("raids on a member", () => {
  const scene = airWorld();
  const mission: AirMissionOrder = {
    factionId: republic,
    kind: "air-mission",
    mission: { kind: "raid", subTerritoryId: "burgos" as never },
    unitId: unit("rep-breguet-bombers")
  };
  const state = inForce(scene, { pacts: [pactOf("p1", [republic, north])] });

  it("a valid raid on a member's site breaks a pact, as warned; a refused one does not", () => {
    const result = turn(scene, state, [submit(republic, [mission])]);
    expect(brokenIn(result)).toMatchObject([
      { against: [north], breaker: republic, kind: "raided", territoryId: territory("castilla-y-leon") }
    ]);
    expect(wouldBreach(state, scene, republic, [mission])).toEqual(brokenIn(result));
    const refused: Order = { ...mission, unitId: unit("north-no-such") };
    expect(brokenIn(turn(scene, state, [submit(republic, [refused])]))).toEqual([]);
    expect(wouldBreach(state, scene, republic, [refused])).toEqual([]);
  });
});

describe("agreements ending, in every shape", () => {
  it("a treaty with a notice already given keeps the first; a notice for a pact the seat left is ignored", () => {
    const treaty = treatyOf("t1", [north, republic], [passage(north, republic)], { notice: { by: republic, turn: 1 } });
    const state = withIntents(
      inForce(scenario, {
        treaties: [treaty],
        pacts: [pactOf("p1", [republic, north], { notices: [{ by: south, turn: 1 }] })]
      }),
      [
        { by: north, how: "notice", id: "t1" },
        { by: south, how: "notice", id: "p1" },
        { by: republic, how: "notice", id: "p1" },
        { by: republic, how: "notice", id: "p1" }
      ]
    );
    const result = turn(scenario, state);
    expect(diplomacyOf(result.finalState).treaties[0]?.notice).toEqual({ by: republic, turn: 1 });
    expect(result.outcomes.filter((outcome) => outcome.kind === "notice-given")).toHaveLength(1);
  });

  it("revoking passage the sender did not grant, or a pact it is not in, does nothing", () => {
    const state = withIntents(
      inForce(scenario, {
        treaties: [treatyOf("t1", [north, republic], [passage(north, republic)])],
        pacts: [pactOf("p1", [republic, north])]
      }),
      [
        { by: republic, how: "now", id: "t1" },
        { by: south, how: "now", id: "p1" }
      ]
    );
    expect(brokenIn(turn(scenario, state))).toEqual([]);
  });

  it("a treaty's notice, once run, ends the pacts it formed and the treaty", () => {
    const treaty = treatyOf("t1", [north, republic], [{ members: [north, republic], type: "non-aggression" }], {
      notice: { by: north, turn: 1 }
    });
    const state = {
      ...inForce(scenario, { treaties: [treaty], pacts: [pactOf("p1", [republic, north], { treatyId: "t1" })] }),
      turnNumber: 2
    };
    const result = turn(scenario, state);
    expect(diplomacyOf(result.finalState).pacts).toBeUndefined();
    expect(result.outcomes.find((outcome) => outcome.kind === "pact-ended")).toMatchObject({ cause: "treaty-ended" });
  });

  it("a pact whose notice has not yet run keeps it waiting, and one that ran leaves the others waiting", () => {
    const pact = pactOf("p1", [republic, north, south], {
      notices: [
        { by: south, turn: 1 },
        { by: north, turn: 2 }
      ]
    });
    const result = turn(scenario, { ...inForce(scenario, { pacts: [pact] }), turnNumber: 2 });
    expect(diplomacyOf(result.finalState).pacts?.[0]).toMatchObject({
      members: [republic, north],
      notices: [{ by: north, turn: 2 }]
    });
  });

  it("passage with every clause revoked leaves no treaty; a held passage kept earns trust", () => {
    const state = withIntents(
      inForce(scenario, { treaties: [treatyOf("t1", [north, republic], [passage(north, republic)])] }),
      [{ by: north, how: "now", id: "t1" }]
    );
    const result = turn(scenario, state);
    expect(diplomacyOf(result.finalState).treaties).toEqual([]);
    expect(result.outcomes.map((outcome) => outcome.kind)).toEqual(
      expect.arrayContaining(["passage-revoked", "treaty-ended"])
    );
    const kept = turn(
      scenario,
      inForce(scenario, { treaties: [treatyOf("t1", [north, republic], [passage(north, republic)])] })
    );
    expect(trustNow(kept.finalState, north, republic)).toBe(52);
  });

  it("a secret agreement's notice costs only in secret entries", () => {
    const state = withIntents(inForce(scenario, { pacts: [pactOf("p1", [republic, north], { secret: true })] }), [
      { by: republic, how: "notice", id: "p1" }
    ]);
    expect(ledgerOf(turn(scenario, state).finalState)?.entries.every((entry) => entry.secret === true)).toBe(true);
  });

  it("a leave-pact promise names a treaty too, and stays broken while the side is in it", () => {
    const promise = treatyOf("t2", [republic, south], [{ pactId: "t1", party: south, type: "leave-pact" }], {
      endTurn: 1
    });
    const other = treatyOf("t1", [south, north], [passage(north, south)]);
    expect(brokenIn(turn(scenario, inForce(scenario, { treaties: [promise, other] })))).toMatchObject([
      { breaker: south, kind: "stayed-in-pact" }
    ]);
  });
});

describe("warnings for a command", () => {
  it("names what leaving at once, or taking passage back, would break", () => {
    const state = inForce(scenario, {
      treaties: [treatyOf("t1", [north, republic], [passage(north, republic)])],
      pacts: [pactOf("p1", [republic, north])]
    });
    expect(wouldBreachIntent(state, republic, { how: "now", id: "p1" })).toMatchObject([
      { kind: "left-without-notice", against: [north] }
    ]);
    expect(wouldBreachIntent(state, north, { how: "now", id: "t1" })).toMatchObject([
      { kind: "passage-revoked", ref: opaque(undefined, "t1") }
    ]);
    expect(wouldBreachIntent(state, republic, { how: "notice", id: "p1" })).toEqual([]);
    expect(wouldBreachIntent(state, south, { how: "now", id: "p1" })).toEqual([]);
    expect(wouldBreachIntent(state, republic, { how: "now", id: "t1" })).toEqual([]);
  });
});

describe("war and stance", () => {
  it("declaring a war that is on already changes nothing; war, rivalry and a public pact set the stance", () => {
    const warring = withDiplomacy(board, { drafts: [], next: {}, treaties: [], wars: [[north, republic]] });
    expect(declareWar(warring, republic, north, 1)).toEqual({ board: warring, breaches: [], outcomes: [] });
    const rules = scenario.diplomacy!.trust;
    expect(stance(rules, diplomacyOf(warring), north, republic)).toBe(-1);
    expect(stance({ ...rules, rivals: [[south, republic]] }, diplomacyOf(board), republic, south)).toBe(-1);
    const secret = inForce(scenario, { pacts: [pactOf("p1", [republic, north], { secret: true })] });
    expect(stance(rules, diplomacyOf(secret), republic, north)).toBe(0);
    expect(
      stance(rules, diplomacyOf(inForce(scenario, { pacts: [pactOf("p1", [republic, north])] })), republic, north)
    ).toBe(1);
  });

  it("war ends a secret pact, said to its members alone", () => {
    const state = inForce(scenario, { pacts: [pactOf("p1", [republic, north], { secret: true })] });
    const war = declareWar(state, republic, north, 1);
    expect(war.outcomes).toContainEqual(
      expect.objectContaining({ cause: "war", kind: "pact-left", member: republic, secret: true })
    );
    expect(war.outcomes).toContainEqual(
      expect.objectContaining({ cause: "dissolved", kind: "pact-ended", secret: true })
    );
    expect(war.breaches).toMatchObject([
      { breaker: republic, against: [north], kind: "left-without-notice", secret: true }
    ]);
  });
});

describe("trust that starts away from the base", () => {
  it("drifts toward the base each turn, in a game with no other diplomacy", () => {
    const scene = world({ trust: { ...scenario.diplomacy!.trust, start: [{ from: republic, to: north, value: 60 }] } });
    const first = turn(scene, start(scene));
    expect(trustNowWith(scene, first.finalState)).toBe(59);
    expect(first.finalState.diplomacy).toBeDefined();
  });
});
