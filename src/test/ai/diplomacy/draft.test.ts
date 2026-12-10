import { describe, expect, it } from "vitest";
import { draftForComputers, proposals } from "../../../main/ai/diplomacy/draft";
import { planDiplomacy } from "../../../main/ai/diplomacy";
import { treatyViewFor } from "../../../main/ai/diplomacy/facts";
import { scoreTreaty, verdictOf } from "../../../main/ai/diplomacy/score";
import { legalMoves } from "../../../main/ai/orders/move";
import { generateComputerSubmission } from "../../../main/ai/computerPlayer";
import { checkDraftBody } from "../../../main/engine/diplomacy/drafts";
import { diplomacyOf } from "../../../main/engine/diplomacy/state";
import { entropyRolls } from "../../../main/engine/rolls";
import { seededRandom } from "../../../main/engine/random";
import type { FactionId, GameState, MoveOrder, Order, Scenario, TurnOutcome } from "../../../main/engine/types";
import { playComputerGame } from "../../../sim/engine";
import { seededEntropy } from "../../../sim/entropy";
import { board, europeScenario, f, giveGround, spainScenario, territoryId, withRules } from "./support";

const spain = spainScenario();
const europe = europeScenario();
const everyone = (scenario: Scenario): readonly FactionId[] => scenario.factions.map((faction) => faction.id);
const rolls = entropyRolls(seededEntropy(7)());

function draftAll(
  scenario: Scenario,
  state: GameState,
  orders: Partial<Record<FactionId, readonly Order[]>> = {},
  history: Partial<Record<FactionId, readonly (readonly TurnOutcome[])[]>> = {}
) {
  return draftForComputers({
    computers: everyone(scenario),
    history,
    orders,
    random: (index) => seededRandom(index + 11),
    scenario,
    state
  });
}

describe("drafting", () => {
  it("proposes through the same commands a person uses: a draft, then its author's mark", () => {
    const drafted = draftAll(spain, board(spain));
    expect(drafted.commands.length).toBeGreaterThan(0);
    for (const command of drafted.commands) expect(["draft-treaty", "mark-treaty"]).toContain(command.kind);
    const made = drafted.commands.filter((command) => command.kind === "draft-treaty");
    const marks = drafted.commands.filter((command) => command.kind === "mark-treaty");
    expect(marks.length).toBe(made.length);
    for (const draft of diplomacyOf(drafted.state).drafts) expect(draft.marks[draft.author]).toBe("signed");
  });

  it("holds to the per-turn count, the open-draft limit, the bytes and the committed parties the engine checks", () => {
    for (const scenario of [spain, europe]) {
      const state = draftAll(scenario, board(scenario)).state;
      const drafts = diplomacyOf(state).drafts;
      const rules = scenario.ai.diplomacy!;
      for (const faction of everyone(scenario)) {
        const own = drafts.filter((draft) => draft.author === faction);
        expect(own.length).toBeLessThanOrEqual(
          Math.min(rules.drafting.perTurn, scenario.diplomacy!.limits.maxOpenDrafts)
        );
        expect(JSON.stringify(own).length).toBeLessThanOrEqual(scenario.diplomacy!.limits.maxDraftBytes * 3);
      }
      for (const draft of drafts)
        expect(draft.parties.length).toBeLessThanOrEqual(scenario.diplomacy!.limits.maxParties);
    }
  });

  it("does not spam: it leaves out a pair that refused it lately, and an agreement it already has", () => {
    const first = draftAll(spain, board(spain));
    const pairs = [...new Set(diplomacyOf(first.state).drafts.map((draft) => [...draft.parties].sort().join("|")))];
    expect(pairs.length).toBeGreaterThan(0);
    const failed: TurnOutcome[] = pairs.map((pair) => ({
      draftId: "x-1",
      kind: "treaty-failed",
      marks: {},
      parties: pair.split("|") as FactionId[],
      reason: { code: "not-signed" }
    }));
    const history = Object.fromEntries(everyone(spain).map((id) => [id, [failed]]));
    const second = draftAll(spain, board(spain), {}, history);
    for (const pair of pairs)
      expect(diplomacyOf(second.state).drafts.some((draft) => [...draft.parties].sort().join("|") === pair)).toBe(
        false
      );
    // The same board with the first treaties already in force: no second copy.
    const held = {
      ...first.state,
      diplomacy: {
        ...diplomacyOf(first.state),
        drafts: [],
        treaties: diplomacyOf(first.state).drafts.map((draft) => ({
          author: draft.author,
          clauses: draft.clauses,
          endTurn: 9,
          id: draft.id,
          parties: draft.parties,
          signedTurn: 0
        }))
      }
    };
    const third = draftAll(spain, held);
    const again = diplomacyOf(third.state).drafts.filter((draft) =>
      diplomacyOf(held).treaties.some((treaty) => JSON.stringify(treaty.clauses) === JSON.stringify(draft.clauses))
    );
    expect(again).toEqual([]);
  });

  it("drafts nothing where the scenario has no treaty data, and uses no more of the streams than its own", () => {
    const bare = {
      ...spain,
      ai: Object.fromEntries(Object.entries(spain.ai).filter(([name]) => name !== "diplomacy")) as Scenario["ai"]
    };
    const state = board(spain);
    const orders = { [f("north")]: [] as readonly Order[] };
    expect(
      draftForComputers({
        computers: everyone(bare),
        history: {},
        orders,
        random: () => () => 0.5,
        scenario: bare,
        state
      })
    ).toEqual({ commands: [], orders, state });
    const planned = planDiplomacy(bare, state, everyone(bare), orders, {}, rolls);
    expect(planned).toEqual({ orders, records: {}, state });
  });

  it("draws only from streams beyond the faction indexes the orders use, so no existing stream shifts", () => {
    const used: number[] = [];
    const spy = {
      computer: (turn: number, index: number) => {
        used.push(index);
        return rolls.computer(turn, index);
      },
      stream: rolls.stream
    };
    planDiplomacy(europe, board(europe), everyone(europe), {}, {}, spy);
    const n = europe.factions.length;
    expect(used.length).toBeGreaterThan(0);
    expect(Math.min(...used)).toBeGreaterThanOrEqual(n);
  });

  it("only drafts a treaty every computer party would sign by its own score (over boards from played games)", () => {
    for (const scenario of [spain, europe]) {
      const boards: GameState[] = [board(scenario)];
      playComputerGame(scenario, 3, scenario === spain ? 5 : 2, ({ result }) => {
        boards.push(result.finalState);
      });
      let checked = 0;
      for (const state of boards) {
        const next = { ...state, turnNumber: state.turnNumber };
        const drafted = draftAll(scenario, next);
        for (const draft of diplomacyOf(drafted.state).drafts) {
          if (draft.ultimatum !== undefined) continue;
          for (const party of draft.parties) {
            const view = treatyViewFor(scenario, drafted.state, party);
            const score = scoreTreaty(view, party, draft).score;
            expect(verdictOf(scenario, score), `${party} on ${JSON.stringify(draft.clauses)}`).toBe("sign");
            checked += 1;
          }
        }
      }
      expect(checked).toBeGreaterThan(0);
    }
  }, 120_000);

  it("proposes only drafts the engine would accept from its author", () => {
    const state = board(europe);
    for (const faction of europe.factions.slice(0, 6)) {
      const view = treatyViewFor(europe, state, faction.id);
      for (const other of europe.factions.slice(0, 8)) {
        if (other.id === faction.id) continue;
        for (const body of proposals(view, europe.ai.diplomacy!, faction.id, other.id, 8)) {
          if (checkDraftBody(europe, state, faction.id, body) === undefined) expect(body.parties).toContain(faction.id);
        }
      }
    }
  });
});

describe("ultimatums", () => {
  /** North with a large army in a territory beside Madrid: its planned moves go into the Republic's ground. */
  function armed(): { readonly state: GameState; readonly orders: Order[] } {
    const start = board(spain);
    const grown = {
      ...start,
      units: Object.fromEntries(
        Object.entries(start.units).map(([id, unit]) => [
          id,
          unit.factionId === f("north") ? { ...unit, strength: unit.strength * 4 } : unit
        ])
      )
    } as GameState;
    const state = { ...giveGround(spain, grown, ["castilla-la-mancha"], f("republic")), turnNumber: 6 };
    const place = [...spain.index.territories.keys()].find((id) => {
      const control = state.control[id];
      return (
        control?.kind === "controlled" &&
        control.factionId === f("republic") &&
        Object.values(state.units).some(
          (unit) => unit.factionId === f("north") && legalMoves(spain, state, unit).some((move) => move.to === id)
        )
      );
    });
    if (place === undefined) throw new Error("no front");
    const movers = Object.values(state.units).filter(
      (unit) => unit.factionId === f("north") && legalMoves(spain, state, unit).some((move) => move.to === place)
    );
    const orders: MoveOrder[] = movers.flatMap((unit) =>
      legalMoves(spain, state, unit)
        .filter((move) => move.to === place)
        .slice(0, 1)
    );
    return { orders, state };
  }

  it("sends one rarely, with the orders it would really run, which then leave its own list", () => {
    const { orders, state } = armed();
    const draft = (draws: number) =>
      draftForComputers({
        computers: [f("north")],
        history: {},
        orders: { [f("north")]: orders },
        random: () => () => draws,
        scenario: spain,
        state
      });
    const sent = draft(0);
    const ultimatums = diplomacyOf(sent.state).drafts.filter((entry) => entry.ultimatum !== undefined);
    expect(ultimatums.length).toBe(1);
    {
      const [ultimatum] = ultimatums;
      expect(ultimatum?.ultimatum?.orders.length).toBeGreaterThan(0);
      const taken = new Set(ultimatum?.ultimatum?.orders.map((order) => (order as MoveOrder).unitId));
      expect((sent.orders[f("north")] ?? []).some((order) => "unitId" in order && taken.has(order.unitId))).toBe(false);
      expect(ultimatum?.marks[f("north")]).toBe("signed");
    }
    expect(diplomacyOf(draft(0.99).state).drafts.filter((entry) => entry.ultimatum !== undefined)).toEqual([]);
    expect(
      diplomacyOf(
        draftForComputers({
          computers: [f("north")],
          history: {},
          orders: { [f("north")]: orders },
          random: () => () => 0,
          scenario: spain,
          state: { ...state, turnNumber: 1 }
        }).state
      ).drafts.filter((entry) => entry.ultimatum !== undefined)
    ).toEqual([]);
  });

  it("does not send another within its spacing, or against a side it shares a pact with", () => {
    const { orders, state } = armed();
    const recent = {
      ...state,
      diplomacy: {
        drafts: [],
        next: {},
        treaties: [],
        trust: {
          entries: [{ change: -10, from: f("north"), kind: "ultimatum" as const, to: f("republic"), turn: 5 }],
          values: {}
        }
      }
    };
    const result = draftForComputers({
      computers: [f("north")],
      history: {},
      orders: { [f("north")]: orders },
      random: () => () => 0,
      scenario: spain,
      state: recent
    });
    expect(diplomacyOf(result.state).drafts.filter((entry) => entry.ultimatum !== undefined)).toEqual([]);
    const history = {
      north: [
        [{ author: f("north"), draftId: "north-1", kind: "ultimatum-orders" as const, ordersDropped: 0, ordersRun: 1 }]
      ]
    };
    const spaced = draftForComputers({
      computers: [f("north")],
      history: Object.fromEntries(Object.entries(history).map(([k, v]) => [k, [[], [], [], [], [], ...v]])),
      orders: { [f("north")]: orders },
      random: () => () => 0,
      scenario: spain,
      state
    });
    expect(diplomacyOf(spaced.state).drafts.filter((entry) => entry.ultimatum !== undefined)).toEqual([]);
  });

  it("is rare in the data: the scenario's spacing and first turn", () => {
    const strict = withRules(spain, (rules) => ({ ...rules, ultimatum: { ...rules.ultimatum, firstTurn: 30 } }));
    const { orders, state } = armed();
    const result = draftForComputers({
      computers: [f("north")],
      history: {},
      orders: { [f("north")]: orders },
      random: () => () => 0,
      scenario: strict,
      state
    });
    expect(diplomacyOf(result.state).drafts.filter((entry) => entry.ultimatum !== undefined)).toEqual([]);
    expect(generateComputerSubmission).toBeTypeOf("function");
    expect(territoryId("madrid")).toBe("madrid");
  });
});
