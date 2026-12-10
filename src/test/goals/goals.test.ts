import { describe, expect, it } from "vitest";
import { conditionMet, leafMet } from "../../main/engine/manifest/conditions";
import { initialGameState, resolveTurn } from "../../main/engine/resolution";
import { declareWar } from "../../main/engine/diplomacy/pacts";
import type {
  FactionId,
  GameState,
  Goal,
  ManifestCondition,
  ManifestLeaf,
  PactRecord,
  Scenario,
  Treaty
} from "../../main/engine/types";
import { evaluateVictory, goalEnds, goalHolds } from "../../main/engine/victory";
import { PackageValidationError } from "../../main/scenarios/loader";
import { playGame } from "../../sim/game";
import spainDocument from "../../scenarios/spanish-civil-war-1936/scenario.json";
import { load, manifestDocument } from "../manifest/fixture";
import type { Json } from "../support/modularFixture";
import { faction, spain, tiny } from "../support/support";

const red = faction("red");
const blue = faction("blue");
const leaf = (kind: string, data: object = {}): ManifestLeaf => ({ kind, ...data }) as ManifestLeaf;

/** Tiny with goals (and a last turn) of the test's own. */
function withGoals(goals: Readonly<Record<string, Goal>>, endTurn?: number, base: Scenario = tiny()): Scenario {
  return { ...base, victory: { ...base.victory, goals: goals, ...(endTurn === undefined ? {} : { endTurn }) } };
}

/** The tiny board with the territories held as listed (the isle contested by both when left out). */
function board(
  scenario: Scenario,
  redHolds: readonly string[],
  blueHolds: readonly string[],
  turnNumber = 1
): GameState {
  const start = initialGameState(scenario);
  const control = { ...start.control } as Record<string, GameState["control"][keyof GameState["control"]]>;
  for (const id of redHolds) control[id] = { factionId: red, kind: "controlled" };
  for (const id of blueHolds) control[id] = { factionId: blue, kind: "controlled" };
  return { ...start, control: control, turnNumber };
}

describe("the goal leaves", () => {
  const scenario = tiny();
  const start = board(scenario, [], []);

  it("counts whole territories, of a list or of every territory that counts", () => {
    expect(leafMet(scenario, start, red, leaf("holds-count", { count: 2 }))).toBe(true);
    expect(leafMet(scenario, start, red, leaf("holds-count", { count: 3 }))).toBe(false);
    expect(leafMet(scenario, start, red, leaf("holds-count", { count: 1, of: ["westfold", "harbor"] }))).toBe(true);
    expect(leafMet(scenario, start, red, leaf("holds-count", { count: 2, of: ["westfold", "harbor"] }))).toBe(false);
    // The contested isle is nobody's whole.
    expect(leafMet(scenario, start, red, leaf("holds-count", { count: 1, of: ["isle"] }))).toBe(false);
  });

  it("caps another side's count", () => {
    expect(leafMet(scenario, start, red, leaf("side-holds-at-most", { count: 2, faction: "blue" }))).toBe(true);
    expect(leafMet(scenario, start, red, leaf("side-holds-at-most", { count: 1, faction: "blue" }))).toBe(false);
    expect(
      leafMet(scenario, start, red, leaf("side-holds-at-most", { count: 0, faction: "blue", of: ["westfold"] }))
    ).toBe(true);
  });

  it("tells a side alive from one gone, a share of contested ground counting as ground", () => {
    const allRed = board(scenario, ["westfold", "highlands", "harbor", "lowlands", "isle"], []);
    const isleOnly = board(scenario, ["westfold", "highlands", "harbor", "lowlands"], []);
    expect(leafMet(scenario, start, red, leaf("side-alive"))).toBe(true);
    expect(leafMet(scenario, allRed, blue, leaf("side-alive"))).toBe(false);
    expect(leafMet(scenario, isleOnly, red, leaf("side-alive", { faction: "blue" }))).toBe(true);
    expect(leafMet(scenario, isleOnly, red, leaf("side-gone", { faction: "blue" }))).toBe(false);
    expect(leafMet(scenario, allRed, red, leaf("side-gone", { faction: "blue" }))).toBe(true);
  });

  it("reads ground part by part where territories are divided", () => {
    const divided = spain();
    const state = initialGameState(divided);
    const [first] = divided.factions;
    const id = first?.id as FactionId;
    expect(leafMet(divided, state, id, leaf("side-alive"))).toBe(true);
    const taken = {
      ...state,
      subTerritories: Object.fromEntries(
        Object.entries(state.subTerritories).map(([sub, entry]) => [sub, { ...entry, holder: faction("nobody") }])
      )
    } as GameState;
    expect(leafMet(divided, taken, id, leaf("side-alive"))).toBe(false);
  });

  it("finds a treaty in force with a clause naming both sides, from the turn it is signed to its last", () => {
    const treaty = (clauses: Treaty["clauses"], endTurn = 4, signedTurn = 2): Treaty => ({
      author: red,
      clauses,
      endTurn,
      id: "red-1",
      parties: [red, blue],
      signedTurn
    });
    const formed = (members: readonly FactionId[], extra: Partial<PactRecord> = {}): PactRecord => ({
      endTurn: 4,
      id: "p1",
      members,
      signedTurn: 2,
      treatyId: "red-1",
      type: "non-aggression",
      ...extra
    });
    const at = (
      treaties: readonly Treaty[],
      turnNumber: number,
      pacts: readonly PactRecord[] = [formed([red, blue])]
    ): GameState => ({ ...start, diplomacy: { drafts: [], next: {}, pacts, treaties }, turnNumber });
    const pact = leaf("treaty-in-force", { clause: "non-aggression", with: "blue" });
    const both: Treaty["clauses"] = [{ members: [red, blue], type: "non-aggression" }];
    expect(leafMet(scenario, at([treaty(both)], 2), red, pact)).toBe(true);
    expect(
      leafMet(scenario, at([treaty(both)], 4), blue, leaf("treaty-in-force", { clause: "non-aggression", with: "red" }))
    ).toBe(true);
    expect(leafMet(scenario, at([treaty(both)], 5), red, pact)).toBe(false);
    expect(leafMet(scenario, at([treaty([{ a: red, b: blue, type: "trade-agreement" }])], 2), red, pact)).toBe(false);
    expect(
      leafMet(
        scenario,
        at([treaty([{ a: red, b: blue, type: "trade-agreement" }])], 2, []),
        red,
        leaf("treaty-in-force", { clause: "trade-agreement", with: "blue" })
      )
    ).toBe(true);
    expect(
      leafMet(scenario, at([treaty([{ members: [red, faction("green")], type: "non-aggression" }])], 2), red, pact)
    ).toBe(false);
    expect(leafMet(scenario, start, red, pact)).toBe(false);
  });

  it("drops a pact clause once a side has left its pact, by notice or by war, and keeps a secret one for its parties", () => {
    const treaty: Treaty = {
      author: red,
      clauses: [{ members: [red, blue, faction("green")], secret: true, type: "non-aggression" }],
      endTurn: 6,
      id: "red-2",
      parties: [red, blue, faction("green")],
      signedTurn: 1
    };
    const at = (pacts: readonly PactRecord[], turnNumber = 3): GameState => ({
      ...start,
      diplomacy: { drafts: [], next: {}, pacts, treaties: [treaty] },
      turnNumber
    });
    const record: PactRecord = {
      endTurn: 6,
      id: "p2",
      members: [red, blue, faction("green")],
      secret: true,
      signedTurn: 1,
      treatyId: "red-2",
      type: "non-aggression"
    };
    const pact = leaf("treaty-in-force", { clause: "non-aggression", with: "blue" });
    // Secret, judged on the whole state: it holds for its parties.
    expect(leafMet(scenario, at([record]), red, pact)).toBe(true);
    // Blue left by notice: Red and Green keep their pact, Red and Blue no longer do.
    expect(leafMet(scenario, at([{ ...record, members: [red, faction("green")] }]), red, pact)).toBe(false);
    expect(
      leafMet(
        scenario,
        at([{ ...record, members: [red, faction("green")] }]),
        red,
        leaf("treaty-in-force", { clause: "non-aggression", with: "green" })
      )
    ).toBe(true);
    // Broken by war: the pact closed and the treaty between them ended.
    const war = declareWar(at([{ ...record, members: [red, blue] }]), blue, red, 3).board;
    expect(leafMet(scenario, war, red, pact)).toBe(false);
    // A pact that ran out.
    expect(leafMet(scenario, at([{ ...record, endTurn: 2 }]), red, pact)).toBe(false);
    // Joining an existing pact: judged by that pact.
    const joining: Treaty = {
      author: blue,
      clauses: [{ members: [red, blue], pactId: "p0", type: "non-aggression" }],
      endTurn: 6,
      id: "blue-1",
      parties: [red, blue],
      signedTurn: 1
    };
    const joined = (members: readonly FactionId[]): GameState => ({
      ...start,
      diplomacy: {
        drafts: [],
        next: {},
        pacts: [{ ...record, id: "p0", members, treatyId: "old-1" }],
        treaties: [joining]
      },
      turnNumber: 3
    });
    expect(leafMet(scenario, joined([red, blue]), red, pact)).toBe(true);
    expect(leafMet(scenario, joined([red]), red, pact)).toBe(false);
    // An aggression pact formed by a joint attack.
    const attack: Treaty = {
      author: red,
      clauses: [{ attackers: [red, blue], territoryId: "isle" as never, turn: 4, type: "joint-attack" }],
      endTurn: 6,
      id: "red-3",
      parties: [red, blue],
      signedTurn: 1
    };
    const aggression: PactRecord = {
      endTurn: 6,
      id: "p3",
      members: [red, blue],
      signedTurn: 1,
      treatyId: "red-3",
      type: "aggression"
    };
    const joint = leaf("treaty-in-force", { clause: "joint-attack", with: "blue" });
    expect(
      leafMet(
        scenario,
        { ...start, diplomacy: { drafts: [], next: {}, pacts: [aggression], treaties: [attack] }, turnNumber: 3 },
        red,
        joint
      )
    ).toBe(true);
    expect(
      leafMet(
        scenario,
        { ...start, diplomacy: { drafts: [], next: {}, pacts: [], treaties: [attack] }, turnNumber: 3 },
        red,
        joint
      )
    ).toBe(false);
  });

  it("ends a pact clause with its treaty at the income step of the last turn, judged where victory judges it", () => {
    const scenario = spain();
    const republic = faction("republic");
    const north = faction("north");
    const start = initialGameState(scenario);
    const signed = (endTurn: number): GameState => ({
      ...start,
      diplomacy: {
        drafts: [],
        next: {},
        pacts: [
          {
            endTurn,
            id: "p1",
            members: [republic, north],
            signedTurn: 0,
            treatyId: "republic-1",
            type: "non-aggression"
          }
        ],
        treaties: [
          {
            author: republic,
            clauses: [{ members: [republic, north], type: "non-aggression" }],
            endTurn,
            id: "republic-1",
            parties: [republic, north],
            signedTurn: 0
          }
        ]
      },
      turnNumber: 1
    });
    const pact = leaf("treaty-in-force", { clause: "non-aggression", with: "north" });
    // Before the turn both are in force; at its end the last turn's income step has ended treaty and pact together.
    expect(leafMet(scenario, signed(1), republic, pact)).toBe(true);
    const last = resolveTurn(scenario, signed(1), [], 1).finalState;
    expect(last.diplomacy?.treaties ?? []).toEqual([]);
    expect(last.diplomacy?.pacts ?? []).toEqual([]);
    expect(leafMet(scenario, last, republic, pact)).toBe(false);
    // A turn before its last, both still stand at the victory step.
    expect(leafMet(scenario, resolveTurn(scenario, signed(2), [], 1).finalState, republic, pact)).toBe(true);
  });

  it("matches a clause to the pact of its own type, and a side in two pacts by the right one", () => {
    const green = faction("green");
    // One treaty with a joint attack (Red and Blue) and a non-aggression clause (Red, Blue and Green).
    const treaty: Treaty = {
      author: red,
      clauses: [
        { attackers: [red, blue], territoryId: "isle" as never, turn: 4, type: "joint-attack" },
        { members: [red, blue, green], type: "non-aggression" }
      ],
      endTurn: 6,
      id: "red-4",
      parties: [red, blue, green],
      signedTurn: 1
    };
    const nonAggression: PactRecord = {
      endTurn: 6,
      id: "p4",
      members: [red, blue, green],
      signedTurn: 1,
      treatyId: "red-4",
      type: "non-aggression"
    };
    const aggression: PactRecord = {
      endTurn: 6,
      id: "p5",
      members: [red, blue],
      signedTurn: 1,
      treatyId: "red-4",
      type: "aggression"
    };
    const at = (pacts: readonly PactRecord[]): GameState => ({
      ...start,
      diplomacy: { drafts: [], next: {}, pacts, treaties: [treaty] },
      turnNumber: 3
    });
    const joint = leaf("treaty-in-force", { clause: "joint-attack", with: "blue" });
    const peace = leaf("treaty-in-force", { clause: "non-aggression", with: "blue" });
    // The aggression pact is gone (Blue left it); the non-aggression pact of the same treaty does not stand in for it.
    expect(leafMet(scenario, at([nonAggression]), red, joint)).toBe(false);
    expect(leafMet(scenario, at([nonAggression, aggression]), red, joint)).toBe(true);
    // Blue in both pacts, then out of the non-aggression one only: the joint attack still binds them, the peace no longer does.
    const left = at([{ ...nonAggression, members: [red, green] }, aggression]);
    expect(leafMet(scenario, left, red, joint)).toBe(true);
    expect(leafMet(scenario, left, red, peace)).toBe(false);
    // A coalition clause matches only a coalition pact.
    const coalition: Treaty = {
      ...treaty,
      clauses: [{ members: [red, blue], pact: "coalition", type: "non-aggression" }],
      id: "red-5"
    };
    const coalitionState = (type: PactRecord["type"]): GameState => ({
      ...start,
      diplomacy: {
        drafts: [],
        next: {},
        pacts: [{ ...nonAggression, id: "p6", members: [red, blue], treatyId: "red-5", type }],
        treaties: [coalition]
      },
      turnNumber: 3
    });
    expect(leafMet(scenario, coalitionState("coalition"), red, peace)).toBe(true);
    expect(leafMet(scenario, coalitionState("defensive"), red, peace)).toBe(false);
  });

  it("reads the trust the other side has in this one, never the reverse", () => {
    const rules = spain().diplomacy;
    const scenarioWithTrust: Scenario = { ...scenario, ...(rules === undefined ? {} : { diplomacy: rules }) };
    const trusting: GameState = {
      ...start,
      diplomacy: {
        drafts: [],
        next: {},
        treaties: [],
        trust: { entries: [], values: { "blue>red": 80, "red>blue": 10 } }
      }
    };
    expect(leafMet(scenarioWithTrust, trusting, red, leaf("trust-at-least", { value: 70, with: "blue" }))).toBe(true);
    expect(leafMet(scenarioWithTrust, trusting, blue, leaf("trust-at-least", { value: 70, with: "red" }))).toBe(false);
    // Without diplomacy there is no trust to have.
    expect(leafMet(scenario, trusting, red, leaf("trust-at-least", { value: 0, with: "blue" }))).toBe(false);
  });

  it("holds an any-of when one of its leaves does", () => {
    const either: ManifestCondition = {
      kind: "any-of",
      of: [leaf("side-gone", { faction: "blue" }), leaf("holds-count", { count: 2, of: ["westfold", "highlands"] })]
    };
    expect(conditionMet(scenario, start, red, either)).toBe(true);
    expect(conditionMet(scenario, start, blue, either)).toBe(false);
  });
});

describe("goals and the end of the game", () => {
  const two = (count: number): Goal => ({ ends: true, requires: [leaf("holds-count", { count })] });

  it("ends the game when a goal that ends it holds, and every side whose goal holds wins", () => {
    const scenario = withGoals({ blue: { ends: false, requires: [leaf("side-alive")] }, red: two(3) });
    expect(evaluateVictory(scenario, board(scenario, ["isle"], []))).toEqual({
      ended: "goal",
      factionIds: ["red", "blue"]
    });
    expect(goalEnds(scenario, blue)).toBe(false);
  });

  it("never ends the game on a goal that does not end it", () => {
    const scenario = withGoals({ blue: { ends: false, requires: [leaf("side-alive")] }, red: two(5) });
    expect(goalHolds(scenario, board(scenario, [], []), blue)).toBe(true);
    expect(evaluateVictory(scenario, board(scenario, [], []))).toBeUndefined();
  });

  it("ends after the last turn: the sides whose goals hold win, and none may", () => {
    const scenario = withGoals({ blue: two(5), red: two(5) }, 3);
    expect(evaluateVictory(scenario, board(scenario, [], [], 2))).toBeUndefined();
    const last = board(scenario, [], [], 3);
    // Blue's goal holds at the last turn but it ends the game only now: it wins alone.
    expect(
      evaluateVictory(withGoals({ blue: { ends: false, requires: two(2).requires }, red: two(5) }, 3), last)
    ).toEqual({ ended: "end-turn", factionIds: ["blue"] });
    expect(evaluateVictory(withGoals({ blue: two(5), red: two(5) }, 3), last)).toEqual({
      ended: "end-turn",
      factionIds: []
    });
  });

  it("keeps the share rule as the goal of a side without one", () => {
    const scenario = withGoals({ red: two(5) });
    expect(goalEnds(scenario, blue)).toBe(true);
    expect(evaluateVictory(scenario, board(scenario, [], ["isle"]))).toEqual({ ended: "goal", factionIds: ["blue"] });
    expect(evaluateVictory(scenario, board(scenario, [], []))).toBeUndefined();
  });

  it("ends a game at its last turn inside resolution, with nobody winning", () => {
    const scenario = withGoals({ blue: two(5), red: two(5) }, 1);
    const result = resolveTurn(scenario, initialGameState(scenario), [], 1);
    expect(result.victory).toEqual({ ended: "end-turn", factionIds: [] });
  });

  it("records a draw at the last turn in the balance harness, apart from a freeze at its own limit", () => {
    const scenario = withGoals({ blue: two(5), red: two(5) }, 2);
    expect(playGame({ scenario, turnLimit: 10, variant: "baseline" }, 1)).toMatchObject({
      end: "draw",
      turns: 2,
      victory: "end-turn",
      winners: []
    });
    expect(
      playGame({ scenario: withGoals({ blue: two(5), red: two(5) }), turnLimit: 2, variant: "baseline" }, 1)
    ).toMatchObject({ end: "freeze", winners: [] });
  });

  it("gives every side of Spain 1936 the same goal: ten territories, Madrid among them", () => {
    const scenario = spain();
    for (const side of scenario.factions) {
      expect(scenario.victory.goals?.[side.id]).toEqual({
        ends: true,
        requires: [
          { count: 10, kind: "holds-count" },
          { count: 1, kind: "holds-count", of: ["madrid"] }
        ]
      });
    }
    expect(scenario.territories.filter((entry) => entry.countsForVictory).length).toBeGreaterThanOrEqual(10);
  });
});

describe("goal loader checks", () => {
  const issuesOf = (goals: Json, extra: Json = {}): readonly string[] => {
    const document = { ...manifestDocument(), ...extra };
    document["victory"] = { ...(document["victory"] as Json), goals };
    try {
      load(document);
      return [];
    } catch (error) {
      if (error instanceof PackageValidationError) return error.issues;
      throw error;
    }
  };
  const goal = (...requires: Json[]): Json => ({ ends: true, requires });
  const typed = (type: string, data: Json = {}): Json => ({ "@type": type, "@data": data });

  it("loads goals that name real sides and places", () => {
    expect(
      issuesOf({
        red: goal(
          typed("holds-count", { count: 4, of: ["westfold", "harbor", "lowlands", "highlands", "isle"] }),
          typed("side-holds-at-most", { count: 1, faction: "blue" })
        ),
        blue: goal(typed("side-alive"), typed("side-gone", { faction: "red" }))
      })
    ).toEqual([]);
  });

  it("refuses an unknown side, an unknown place and a goal about its own side", () => {
    const issues = issuesOf({
      green: goal(typed("side-alive")),
      red: goal(typed("holds-count", { count: 1, of: ["atlantis"] }), typed("side-gone", { faction: "red" }))
    });
    expect(issues.join("\n")).toMatch(/green/);
    expect(issues.join("\n")).toMatch(/atlantis/);
    expect(issues.join("\n")).toMatch(/names the goal's own side/);
  });

  it("needs a diplomacy block, allowing the clause, for treaty and trust conditions", () => {
    expect(issuesOf({ red: goal(typed("trust-at-least", { value: 60, with: "blue" })) }).join("\n")).toMatch(
      /needs a diplomacy block/
    );
    const diplomacy = {
      diplomacy: { ...((spainDocument as unknown as Json)["diplomacy"] as Json), clauses: ["transfer"] }
    };
    const issues = issuesOf(
      { red: goal(typed("treaty-in-force", { clause: "non-aggression", with: "blue" })) },
      diplomacy
    );
    expect(issues.join("\n")).toMatch(/clause "non-aggression" is not one/);
  });

  it("refuses a goal that ends the game and holds at the start", () => {
    expect(issuesOf({ red: goal(typed("holds-count", { count: 1 })) }).join("\n")).toMatch(
      /the goal holds at the start/
    );
    expect(issuesOf({ red: { ends: false, requires: [typed("holds-count", { count: 1 })] } })).toEqual([]);
  });
});
