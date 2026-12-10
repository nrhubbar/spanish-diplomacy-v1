import { describe, expect, it } from "vitest";
import { keepOrBreak, stayScore, trustCost } from "../../../main/ai/diplomacy/keep";
import { treatyViewFor } from "../../../main/ai/diplomacy/facts";
import { legalMoves } from "../../../main/ai/orders/move";
import type { Breach, GameState, MoveOrder, Order, Scenario, UnitId } from "../../../main/engine/types";
import { validateMoveOrder, validateSubmission } from "../../../main/engine/validation";
import { board, f, spainScenario, territoryId, withMotives, withPact, withRules, omitKey } from "./support";

const spain = spainScenario();
const [republic, north, south] = [f("republic"), f("north"), f("south")];

/** The Republic's legal attacks on ground the north holds. */
function attacks(scenario: Scenario, state: GameState): readonly MoveOrder[] {
  return Object.values(state.units)
    .filter((unit) => unit.factionId === republic)
    .flatMap((unit) =>
      legalMoves(scenario, state, unit).filter((move) => {
        const control = state.control[move.to];
        return control?.kind === "controlled" && control.factionId === north;
      })
    );
}

const pacted = (turn: number): GameState => ({ ...withPact(board(spain), [republic, north]), turnNumber: turn });
const eager = (scenario: Scenario): Scenario =>
  withMotives(scenario, republic, (m) => ({
    ...m,
    temperament: { ...m.temperament, breakThreshold: 0 },
    wants: [...spain.index.territories.keys()].map((territory) => ({ territory, value: 300 }))
  }));
const always = (): number => 0.5;

describe("keep or break", () => {
  it("keeps a promise when breaking it gains too little, and leaves the orders out, with a record", () => {
    const state = pacted(10);
    const orders = attacks(spain, state).slice(0, 1) as readonly Order[];
    expect(orders.length).toBe(1);
    const stingy = withRules(
      withMotives(spain, republic, (m) => ({ ...m, wants: [] })),
      (rules) => ({ ...rules, breaks: { ...rules.breaks, trustPrice: 0.2 } })
    );
    const result = keepOrBreak(stingy, state, republic, orders, always);
    expect(result.orders).toEqual([]);
    expect(result.records).toHaveLength(1);
    expect(result.records[0]).toMatchObject({ breach: "attacked", kind: "kept", turn: 10 });
    expect(result.records[0]?.against).toEqual([north]);
  });

  it("breaks it when the gain beats the trust it costs, and says so in a reason record", () => {
    const state = pacted(10);
    const orders = attacks(spain, state);
    const rich = eager(spain);
    const result = keepOrBreak(rich, state, republic, orders, always);
    expect(result.orders).toEqual(orders);
    const broke = result.records.filter((record) => record.kind === "broke");
    expect(broke.length).toBeGreaterThan(0);
    for (const record of broke) {
      expect(record.gain).toBeGreaterThan(record.cost);
      expect(record.place).toBeDefined();
      expect(record.ref).toBe("p1");
    }
  });

  it("is slower to break in the first turns of a game", () => {
    const orders = attacks(spain, pacted(2));
    const rich = withRules(eager(spain), (rules) => ({ ...rules, breaks: { ...rules.breaks, earlyBonus: 10000 } }));
    expect(
      keepOrBreak(rich, pacted(2), republic, orders, always).records.every((record) => record.kind === "kept")
    ).toBe(true);
    expect(
      keepOrBreak(rich, pacted(10), republic, orders, always).records.some((record) => record.kind === "broke")
    ).toBe(true);
  });

  it("leaves a close call to the seeded stream", () => {
    const state = pacted(10);
    const orders = attacks(spain, state).slice(0, 1);
    const view = treatyViewFor(spain, state, republic);
    expect(view.self).toBe(republic);
    // Somewhere between "keeps" and "breaks" the trust price puts the net within the band: the draw decides it.
    let decided = 0;
    for (let price = 0.02; price <= 0.08; price += 0.0005) {
      const tuned = withRules(spain, (rules) => ({
        ...rules,
        breaks: { ...rules.breaks, trustPrice: price },
        factions: {
          ...rules.factions,
          [republic]: {
            ...rules.factions[republic]!,
            temperament: { ...rules.factions[republic]!.temperament, breakThreshold: 0 }
          }
        }
      }));
      const low = keepOrBreak(tuned, state, republic, orders, () => 0.01).records[0]?.kind;
      const high = keepOrBreak(tuned, state, republic, orders, () => 0.99).records[0]?.kind;
      if (low === "broke" && high === "kept") decided += 1;
    }
    expect(decided).toBeGreaterThan(0);
  });

  it("does nothing where it breaks no promise", () => {
    const state = board(spain);
    const orders = attacks(spain, state);
    expect(keepOrBreak(spain, state, republic, orders, always)).toEqual({ orders, records: [] });
    const ai = omitKey(spain.ai, "diplomacy");
    expect(keepOrBreak({ ...spain, ai }, pacted(10), republic, orders, always)).toEqual({ orders, records: [] });
  });

  it("keeps a promise to attack by marching, or says it broke it when it cannot", () => {
    const state: GameState = { ...board(spain), turnNumber: 3 };
    const target = [...spain.index.territories.keys()].find((id) =>
      attacks(spain, state).some((move) => move.to === id)
    ) as string;
    const pact = {
      endTurn: 9,
      id: "ag",
      members: [republic, south],
      signedTurn: 1,
      target: { territoryId: territoryId(target), turn: 3 },
      treatyId: "ag-t",
      type: "aggression" as const
    };
    const withTarget = {
      ...state,
      diplomacy: {
        drafts: [],
        next: {},
        pacts: [pact],
        treaties: [
          {
            author: republic,
            clauses: [
              { attackers: [republic, south], territoryId: territoryId(target), turn: 3, type: "joint-attack" as const }
            ],
            endTurn: 9,
            id: "ag-t",
            parties: [republic, south],
            signedTurn: 1
          }
        ]
      }
    };
    const result = keepOrBreak(spain, withTarget, republic, [], always);
    expect(result.orders.some((order) => order.kind === "move" && order.to === territoryId(target))).toBe(true);
    expect(result.records[0]).toMatchObject({ breach: "joint-attack-missed", kind: "kept" });
    // South has no army that can reach it.
    const cannot = keepOrBreak(spain, withTarget, south, [], always);
    expect(cannot.records[0]).toMatchObject({ kind: "broke", breach: "joint-attack-missed" });
  });

  it("never keeps a promise with a march the rules refuse, such as aircraft into ground without an airfield", () => {
    // The north's only unit is an aircraft. Its raw ground routes reach ground where the north has
    // no airfield, so a march there is refused (`move-needs-building`); it must not become the duty.
    const base = board(spain);
    const aircraft = base.units["north-leon-recon" as UnitId];
    expect(aircraft?.factionId).toBe(north);
    const alone: GameState = { ...base, turnNumber: 3, units: { [aircraft!.id]: aircraft! } };
    const refused = legalMoves(spain, alone, aircraft!).find((move) => {
      const verdict = validateMoveOrder(spain, alone, move);
      return !verdict.ok && verdict.refusal.code === "move-needs-building";
    });
    expect(refused).toBeDefined();
    const target = refused!.to;
    const pact = {
      endTurn: 9,
      id: "ag",
      members: [north, south],
      signedTurn: 1,
      target: { territoryId: target, turn: 3 },
      treatyId: "ag-t",
      type: "aggression" as const
    };
    const owing: GameState = {
      ...alone,
      diplomacy: {
        drafts: [],
        next: {},
        pacts: [pact],
        treaties: [
          {
            author: north,
            clauses: [{ attackers: [north, south], territoryId: target, turn: 3, type: "joint-attack" as const }],
            endTurn: 9,
            id: "ag-t",
            parties: [north, south],
            signedTurn: 1
          }
        ]
      }
    };
    const result = keepOrBreak(spain, owing, north, [], always);
    expect(validateSubmission(spain, owing, north, { factionId: north, orders: result.orders })).toEqual({ ok: true });
    expect(result.orders).toEqual([]);
    expect(result.records[0]).toMatchObject({ breach: "joint-attack-missed", kind: "broke" });
  });

  it("answers a defensive pact's debt by attacking whoever attacked a member", () => {
    const state: GameState = { ...board(spain), turnNumber: 5 };
    const aggressor = north;
    const pact = {
      endTurn: 12,
      id: "df",
      members: [republic, south],
      owed: [{ by: republic, due: 5, for: south, vs: aggressor }],
      signedTurn: 1,
      treatyId: "df-t",
      type: "defensive" as const
    };
    const withDebt = {
      ...state,
      diplomacy: {
        drafts: [],
        next: {},
        pacts: [pact],
        treaties: [
          {
            author: republic,
            clauses: [{ members: [republic, south], pact: "defensive" as const, type: "non-aggression" as const }],
            endTurn: 12,
            id: "df-t",
            parties: [republic, south],
            signedTurn: 1
          }
        ]
      }
    };
    const result = keepOrBreak(spain, withDebt, republic, [], always);
    expect(result.records[0]).toMatchObject({ breach: "defence-missed" });
    if (result.records[0]?.kind === "kept") expect(result.orders.length).toBe(1);
  });

  it("counts what a break costs in trust, and what staying in an agreement is worth", () => {
    const state = pacted(10);
    const view = treatyViewFor(spain, state, republic);
    const breach: Breach = { against: [north], breaker: republic, kind: "attacked", ref: "p1", turn: 10 };
    const friends = withPact(
      withPact(state, [north, south], "non-aggression", "p2"),
      [republic, north],
      "non-aggression",
      "p1b"
    );
    expect(trustCost(view, spain.ai.diplomacy!, republic, breach)).toBeGreaterThan(0);
    expect(trustCost(treatyViewFor(spain, friends, republic), spain.ai.diplomacy!, republic, breach)).toBeGreaterThan(
      trustCost(view, spain.ai.diplomacy!, republic, breach)
    );
    expect(typeof stayScore(view, republic, "p1")).toBe("number");
    expect(stayScore(view, republic, "nothing")).toBe(0);
    expect(spain.ai.diplomacy?.factions[north]).toBeDefined();
  });
});
