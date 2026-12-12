import { describe, expect, it } from "vitest";
import { planDiplomacy } from "../../../main/ai/diplomacy";
import { generateComputerSubmission } from "../../../main/ai/computerPlayer";
import { scoreTreaty } from "../../../main/ai/diplomacy/score";
import { treatyViewFor } from "../../../main/ai/diplomacy/facts";
import { whatWouldItTake } from "../../../main/ai/diplomacy/suggest";
import { diplomacyOf } from "../../../main/engine/diplomacy/state";
import { entropyRolls } from "../../../main/engine/rolls";
import type { FactionId, GameState, Order, Scenario } from "../../../main/engine/types";
import { playComputerGame } from "../../../sim/engine";
import { seededEntropy } from "../../../sim/entropy";
import { board, body, europeScenario, f, spainScenario, transfer } from "./support";

const rolls = entropyRolls(seededEntropy(5)());

/** The board after a few turns of play, so there are treaties, trust and queues to hide. */
function played(scenario: Scenario, turns: number): GameState {
  let last = board(scenario);
  playComputerGame(scenario, 9, turns, ({ result }) => {
    last = { ...result.finalState, turnNumber: result.finalState.turnNumber + 1 };
  });
  return last;
}

/** What one seat keeps to itself, changed: its treasury, what it queued and trains, what it has told nobody it will do. */
function changed(_scenario: Scenario, state: GameState, seat: FactionId): GameState {
  const subTerritories = Object.fromEntries(
    Object.entries(state.subTerritories).map(([id, site]) => [id, site.holder === seat ? { ...site, queue: [] } : site])
  );
  const base = state.diplomacy ?? { drafts: [], next: {}, treaties: [] };
  return {
    ...state,
    diplomacy: { ...base, intents: [...(base.intents ?? []), { by: seat, how: "notice", id: "nothing" }] },
    subTerritories: subTerritories,
    training: state.training.filter((item) => item.factionId !== seat),
    treasuries: { ...state.treasuries, [seat]: { funds: 987, manpower: 654 } }
  };
}

/** What two seats keep to themselves: a secret pact and its treaty, and a draft of theirs with marks. */
function secretBetween(state: GameState, a: FactionId, b: FactionId): GameState {
  const base = state.diplomacy ?? { drafts: [], next: {}, treaties: [] };
  const clauses = [{ members: [a, b], secret: true as const, type: "non-aggression" as const }];
  return {
    ...state,
    diplomacy: {
      ...base,
      drafts: [
        ...base.drafts,
        {
          author: a,
          clauses,
          id: `${a}-99`,
          lifetime: 3,
          marks: { [a]: "signed", [b]: "refused" },
          parties: [a, b],
          revision: 1
        } as never
      ],
      pacts: [
        ...(base.pacts ?? []),
        {
          endTurn: 30,
          id: "hidden-pact",
          members: [a, b],
          secret: true as const,
          signedTurn: 0,
          treatyId: "hidden-treaty",
          type: "non-aggression" as const
        }
      ],
      treaties: [
        ...base.treaties,
        { author: a, clauses, endTurn: 30, id: "hidden-treaty", parties: [a, b], signedTurn: 0 }
      ]
    }
  };
}

describe("hidden state", () => {
  it.each([
    ["Spain", spainScenario(), 4],
    ["Europe", europeScenario(), 2]
  ] as const)(
    "%s: a computer's choices are the same whatever another seat keeps private",
    (_name, scenario, turns) => {
      const state = played(scenario, turns);
      const computers = scenario.factions.map((faction) => faction.id);
      const planned = (board: GameState): Partial<Record<FactionId, readonly Order[]>> =>
        Object.fromEntries(
          computers.map((id, index) => [
            id,
            generateComputerSubmission(scenario, board, id, rolls.computer(board.turnNumber, index)).orders
          ])
        );
      const base = planDiplomacy(scenario, state, computers, planned(state), {}, rolls);
      for (const seat of computers.slice(0, 4)) {
        const other = changed(scenario, state, seat);
        const result = planDiplomacy(scenario, other, computers, planned(other), {}, rolls);
        for (const id of computers.filter((candidate) => candidate !== seat)) {
          expect(result.orders[id], `${id} orders when ${seat} changes`).toEqual(base.orders[id]);
          expect(result.records[id], `${id} records`).toEqual(base.records[id]);
          const drafts = (state: GameState) =>
            diplomacyOf(state).drafts.filter((draft) => draft.author === id && !draft.parties.includes(seat));
          expect(drafts(result.state), `${id} drafts`).toEqual(drafts(base.state));
        }
      }
    },
    120_000
  ); // a cap for a loaded parallel run (Europe plans every seat twice), not a speed target

  it("is the same whatever other seats do in secret: their orders, marks, secret treaties and Manifest progress", () => {
    const scenario = europeScenario();
    const state = played(scenario, 2);
    const computers = scenario.factions.map((faction) => faction.id);
    const planned = (board: GameState, silent: readonly FactionId[]): Partial<Record<FactionId, readonly Order[]>> =>
      Object.fromEntries(
        computers.map((id, index) => [
          id,
          silent.includes(id)
            ? []
            : generateComputerSubmission(scenario, board, id, rolls.computer(board.turnNumber, index)).orders
        ])
      );
    const base = planDiplomacy(scenario, state, computers, planned(state, []), {}, rolls);
    for (const [a, b] of [
      [computers[0]!, computers[1]!],
      [computers[4]!, computers[7]!]
    ] as const) {
      const other = secretBetween(changed(scenario, state, a), a, b);
      const result = planDiplomacy(scenario, other, computers, planned(other, [a, b]), {}, rolls);
      for (const id of computers.filter((candidate) => candidate !== a && candidate !== b)) {
        expect(result.orders[id], `${id} orders when ${a} and ${b} act in secret`).toEqual(base.orders[id]);
        expect(result.records[id], `${id} records`).toEqual(base.records[id]);
        // The draft numbers count every draft the seat made, including those with a or b, which may differ: compare what each says.
        const own = (board: GameState) =>
          diplomacyOf(board)
            .drafts.filter((draft) => draft.author === id && !draft.parties.includes(a) && !draft.parties.includes(b))
            .map((draft) => ({ ...draft, id: "" }));
        expect(own(result.state), `${id} drafts`).toEqual(own(base.state));
      }
    }
  }, 180_000);

  it("scores and suggests the same whatever another seat keeps private, and from its own view only", () => {
    const scenario = europeScenario();
    const state = played(scenario, 2);
    const [me, them, third] = [f("austria"), f("bavaria"), f("france")];
    const draft = body([me, them], [transfer(them, me, 1)], 4);
    const before = scoreTreaty(treatyViewFor(scenario, state, me), me, draft);
    const after = scoreTreaty(treatyViewFor(scenario, changed(scenario, state, third), me), me, draft);
    expect(after).toEqual(before);
    expect(whatWouldItTake(treatyViewFor(scenario, changed(scenario, state, them), me), me, draft)).toEqual(
      whatWouldItTake(treatyViewFor(scenario, state, me), me, draft)
    );
    // Its view holds nobody else's treasury.
    expect(Object.keys(treatyViewFor(scenario, state, me).state.treasuries)).toEqual([me]);
  });
});
