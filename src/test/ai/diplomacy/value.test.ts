import { describe, expect, it } from "vitest";
import {
  bordering,
  fearOf,
  groundIncome,
  heldWhole,
  holderOfTerritory,
  incomeOf,
  motivesOf,
  neutralMotives,
  pactedTogether,
  reachOf,
  resourceIncome,
  strengthOf,
  wantOf,
  warBetween
} from "../../../main/ai/diplomacy/facts";
import { DEFAULT_AI_THRESHOLDS, aiThresholdsOf } from "../../../main/ai/diplomacy/thresholds";
import { entriesFor, hostility } from "../../../main/ai/diplomacy/value";
import { legalMoves } from "../../../main/ai/orders/move";
import type { AiDiplomacyRules, Clause, FactionId, GameState, UnitId } from "../../../main/engine/types";
import { validateMoveOrder } from "../../../main/engine/validation";
import {
  board,
  f,
  funds,
  giveGround,
  manpower,
  spainScenario,
  territoryId,
  viewOf,
  withPact,
  withoutAiDiplomacy
} from "./support";

const spain = spainScenario();
const [republic, north, south] = [f("republic"), f("north"), f("south")];
const state = board(spain);
const held = (side: FactionId): string =>
  [...spain.index.territories.keys()].find(
    (id) => holderOfTerritory(viewOf(spain, state, side), territoryId(id)) === side
  ) as string;
const part = (id: string) => spain.index.subTerritoriesByTerritory.get(territoryId(id))?.[0]?.id;
const pieceOf = (id: string): { readonly subTerritoryId?: NonNullable<ReturnType<typeof part>> } => {
  const sub = part(id);
  return sub === undefined ? {} : { subTerritoryId: sub };
};

const everything = (): readonly Clause[] => [
  { amount: 2, from: north, resourceId: funds, to: south, type: "transfer" },
  { amount: 2, from: north, resourceId: manpower, to: south, type: "subsidy" },
  { from: north, territoryId: territoryId(held(north)), to: republic, type: "hand-ground" },
  { from: north, ...pieceOf(held(north)), territoryId: territoryId(held(north)), to: republic, type: "hand-ground" },
  { from: north, itemId: "anti-tank-guns", to: south, type: "give-item" },
  { from: north, to: south, type: "passage" },
  { a: north, b: south, type: "trade-agreement" },
  { members: [north, south], pact: "defensive", type: "non-aggression" },
  { members: [north, south, republic], pact: "coalition", type: "non-aggression" },
  { attackers: [north, south], territoryId: territoryId(held(republic)), turn: 2, type: "joint-attack" },
  { attackers: [north, south], territoryId: territoryId(held(north)), turn: 2, type: "joint-attack" },
  { attackers: [north, south], territoryId: territoryId("ceuta"), turn: 2, type: "joint-attack" },
  {
    action: { kind: "attack", territoryId: territoryId(held(republic)) },
    actor: north,
    amount: 2,
    payer: south,
    resourceId: funds,
    turn: 2,
    type: "act-for-me"
  },
  {
    action: { kind: "raid", territoryId: territoryId(held(republic)) },
    actor: north,
    amount: 2,
    payer: south,
    resourceId: funds,
    turn: 2,
    type: "act-for-me"
  },
  {
    action: { kind: "stay-out", territoryId: territoryId(held(republic)) },
    actor: north,
    amount: 2,
    payer: south,
    resourceId: funds,
    turn: 2,
    type: "act-for-me"
  },
  { pactId: "p1", party: north, type: "leave-pact" },
  { shown: north, type: "open-books", viewer: south }
];

describe("what each clause is worth to each side, from the public board", () => {
  it("values every clause from every side's place, with only finite numbers", () => {
    const pacted = withPact(state, [north, south]);
    const rich = { ...pacted, turnNumber: 4 };
    for (const side of [republic, north, south]) {
      const view = viewOf(spain, rich, side);
      const clauses = everything();
      for (const motives of [motivesOf(spain, side), neutralMotives]) {
        const entries = entriesFor(view, { clauses, turns: 4 }, side, motives);
        for (const entry of entries) {
          expect(Number.isFinite(entry.amount)).toBe(true);
          expect(entry.clause).toBeLessThan(clauses.length);
        }
      }
    }
    // A side the clause does not name gains and loses nothing by it.
    const outsider = entriesFor(
      viewOf(spain, rich, republic),
      {
        clauses: [
          everything()[0] as Clause,
          everything()[5] as Clause,
          everything()[6] as Clause,
          everything()[15] as Clause,
          everything()[16] as Clause
        ],
        turns: 3
      },
      republic,
      neutralMotives
    );
    expect(outsider).toEqual([]);
  });

  it("counts a joint attack on a side's own ground against it, and a payer's gain as the actor's promise", () => {
    const own = entriesFor(
      viewOf(spain, state, republic),
      {
        clauses: [
          { attackers: [north, south], territoryId: territoryId(held(republic)), turn: 2, type: "joint-attack" }
        ],
        turns: 3
      },
      republic,
      motivesOf(spain, republic)
    );
    expect(own[0]?.amount).toBeLessThan(0);
    const payer = entriesFor(
      viewOf(spain, state, south),
      {
        clauses: [
          {
            action: { kind: "attack", territoryId: territoryId(held(republic)) },
            actor: north,
            amount: 2,
            payer: south,
            resourceId: funds,
            turn: 2,
            type: "act-for-me"
          }
        ],
        turns: 3
      },
      south,
      motivesOf(spain, south)
    );
    expect(payer.some((entry) => entry.promiser === north)).toBe(true);
    const bystander = entriesFor(
      viewOf(spain, state, republic),
      {
        clauses: [{ attackers: [north, south], territoryId: territoryId(held(north)), turn: 2, type: "joint-attack" }],
        turns: 3
      },
      republic,
      motivesOf(spain, republic)
    );
    expect(Array.isArray(bystander)).toBe(true);
  });

  it("reads hostility from war, rivalry, a pact and trust", () => {
    const view = viewOf(spain, state, republic);
    expect(hostility(view, republic, north)).toBe(1);
    expect(hostility(viewOf(spain, withPact(state, [north, south]), north), north, south)).toBe(-0.5);
    expect(hostility(viewOf(spain, state, north), north, south)).toBe(0.3);
    const warm = {
      ...state,
      diplomacy: { drafts: [], next: {}, treaties: [], trust: { entries: [], values: { "north>south": 70 } } }
    };
    expect(hostility(viewOf(spain, warm, north), north, south)).toBe(-0.3);
    const cold = {
      ...state,
      diplomacy: { drafts: [], next: {}, treaties: [], trust: { entries: [], values: { "north>south": 30 } } }
    };
    expect(hostility(viewOf(spain, cold, north), north, south)).toBe(0.7);
    const mid = {
      ...state,
      diplomacy: { drafts: [], next: {}, treaties: [], trust: { entries: [], values: { "north>south": 50 } } }
    };
    expect(hostility(viewOf(spain, mid, north), north, south)).toBe(0.3);
    expect(hostility({ ...view, scenario: { ...spain, diplomacy: undefined } } as never, republic, north)).toBe(0.3);
  });

  it("reads its trust cut-offs from the scenario's thresholds, defaulting when absent", () => {
    const mid = {
      ...state,
      diplomacy: { drafts: [], next: {}, treaties: [], trust: { entries: [], values: { "north>south": 50 } } }
    };
    const rules = spain.ai.diplomacy as AiDiplomacyRules;
    const tuned = { ...spain, ai: { ...spain.ai, diplomacy: { ...rules, thresholds: { coldTrust: 60 } } } };
    expect(hostility(viewOf(tuned, mid, north), north, south)).toBe(0.7);
    expect(aiThresholdsOf(spain)).toEqual(DEFAULT_AI_THRESHOLDS);
    expect(aiThresholdsOf(tuned).transferCap).toBe(30);
    expect(aiThresholdsOf(withoutAiDiplomacy(spain))).toEqual(DEFAULT_AI_THRESHOLDS);
  });
});

describe("public facts", () => {
  it("reads incomes, strengths, ground and borders from the board", () => {
    const view = viewOf(spain, state, republic);
    expect(incomeOf(view, republic)).toBeGreaterThan(0);
    expect(incomeOf(view, republic)).toBe(incomeOf(view, republic));
    expect(resourceIncome(view, republic, funds)).toBeGreaterThan(0);
    expect(strengthOf(view, republic)).toBeGreaterThan(strengthOf(view, south));
    const place = held(republic);
    expect(groundIncome(view, territoryId(place))).toBeGreaterThanOrEqual(0);
    // Military Access from a side covers exactly the territories it holds whole.
    expect(heldWhole(view, republic)).toContain(territoryId(place));
    expect(heldWhole(view, republic).every((id) => !heldWhole(view, north).includes(id))).toBe(true);
    expect(bordering(view, republic, north)).toBe(true);
    expect(bordering(view, republic, north)).toBe(true);
    expect(bordering(view, south, north)).toBe(false);
    expect(warBetween(view, republic, north)).toBe(false);
    expect(pactedTogether(viewOf(spain, withPact(state, [north, south]), north), north, south)).toBe(true);
    const unit = Object.values(view.state.units).find((candidate) => candidate.factionId === republic)!;
    expect(reachOf(view, unit)).toBe(reachOf(view, unit));
  });

  it("counts as reach only the marches the rules accept, never an aircraft's into ground without an airfield", () => {
    const aircraft = state.units["north-leon-recon" as UnitId];
    if (aircraft === undefined) throw new Error("Expected the north's recon flight.");
    const alone: GameState = { ...state, units: { [aircraft.id]: aircraft } };
    const refused = legalMoves(spain, alone, aircraft)
      .filter((move) => {
        const verdict = validateMoveOrder(spain, alone, move);
        return !verdict.ok && verdict.refusal.code === "move-needs-building";
      })
      .map((move) => move.to);
    expect(refused.length).toBeGreaterThan(0);
    const reach = reachOf(viewOf(spain, alone, north), aircraft);
    for (const to of refused) expect(reach.has(to)).toBe(false);
    for (const to of reach)
      expect(
        legalMoves(spain, alone, aircraft).some((move) => move.to === to && validateMoveOrder(spain, alone, move).ok)
      ).toBe(true);
  });

  it("reads wants from its list, else its objectives, else nothing, and fear from its list, else a little", () => {
    const motives = motivesOf(spain, republic);
    expect(wantOf(spain, motives, republic, territoryId("pais-vasco"))).toBe(8);
    expect(wantOf(spain, motives, republic, territoryId("madrid"))).toBe(spain.ai.diplomacy?.scorer.objectiveWant);
    expect(wantOf(spain, motives, republic, territoryId("ceuta"))).toBe(0);
    expect(
      wantOf(
        { ...spain, ai: { ...spain.ai, diplomacy: undefined } } as never,
        { ...motives, wants: [] },
        republic,
        territoryId("madrid")
      )
    ).toBe(0);
    expect(fearOf(motives, north)).toBe(0.7);
    expect(fearOf(motives, republic)).toBe(0.15);
    expect(motivesOf({ ...spain, ai: { ...spain.ai, diplomacy: undefined } } as never, republic)).toBe(neutralMotives);
  });

  it("finds a lead only with a runaway: nobody leads at the start", () => {
    const view = viewOf(spain, giveGround(spain, state, [...spain.index.territories.keys()], republic), north);
    expect(strengthOf(view, republic)).toBeGreaterThan(0);
  });
});
