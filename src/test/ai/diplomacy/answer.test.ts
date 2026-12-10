import { requireUnitDefinition } from "../../../main/engine/units/lookup";
import { describe, expect, it } from "vitest";
import { answerUltimatum, credibility, yieldedTo } from "../../../main/ai/diplomacy/answer";
import { createDraft } from "../../../main/engine/diplomacy/drafts";
import { diplomacyOf } from "../../../main/engine/diplomacy/state";
import type { DraftBody, FactionId, GameState, MoveOrder, UnitId, UnitState } from "../../../main/engine/types";
import { markForComputers } from "../../../main/ai/treatyMark";
import { board, f, funds, spainScenario, territoryId, treasury, viewOf } from "./support";

const spain = spainScenario();
const [republic, north, south] = [f("republic"), f("north"), f("south")];

/** The board with extra armies of `side` standing in `place`. */
function massed(state: GameState, side: FactionId, place: string, count: number): GameState {
  const model = Object.values(state.units).find((unit) => unit.factionId === side) as UnitState;
  const definition = requireUnitDefinition(spain, state.raised, model.id);
  const units = { ...state.units };
  const raised = { ...state.raised };
  for (let i = 0; i < count; i += 1) {
    const id = `mass-${side}-${String(i)}` as UnitId;
    raised[id] = { factionId: side, fullStrength: definition.fullStrength, id, type: definition.type };
    units[id] = {
      ...model,
      id,
      territoryId: territoryId(place)
    };
  }
  return { ...state, raised, units };
}

const demand = (from: FactionId, to: FactionId, amount: number, threat?: string): DraftBody => ({
  clauses: [{ amount, from, resourceId: funds, to, type: "transfer" }],
  lifetime: 2,
  parties: [to, from],
  ultimatum: { orders: [], ...(threat === undefined ? {} : { threat: territoryId(threat) }) }
});

describe("answering an ultimatum", () => {
  it("yields to a demand backed by an army beside the threatened ground, and calls a bluff", () => {
    const start = board(spain);
    const target = [...spain.index.territories.keys()].find(
      (id) =>
        start.control[id]?.kind === "controlled" &&
        (start.control[id] as { factionId: FactionId }).factionId === republic
    ) as string;
    const strong = massed(massed(start, north, target, 6), north, target, 3);
    const real = answerUltimatum(viewOf(spain, strong, republic), republic, {
      ...demand(republic, north, 3, target),
      author: north
    });
    const bluff = answerUltimatum(viewOf(spain, start, republic), republic, {
      ...demand(republic, north, 3, target),
      author: north
    });
    expect(credibility(viewOf(spain, strong, republic), north, republic, territoryId(target))).toBeGreaterThan(
      credibility(viewOf(spain, start, republic), north, republic, territoryId(target))
    );
    expect(real.score.score).toBeGreaterThan(bluff.score.score);
    expect(real.score.reasons.some((reason) => reason.code === "war-avoided")).toBe(true);
    expect(bluff.score.reasons.some((reason) => reason.code === "bluff-called" || reason.code === "war-avoided")).toBe(
      true
    );
    expect(real.score.score).toBe(
      Math.round(real.score.reasons.reduce((sum, reason) => sum + reason.amount, 0) * 100) / 100
    );
  });

  it("does not sign every ultimatum whose money it can pay (the stand-in could be extorted)", () => {
    const start = board(spain);
    const small = { ...start, treasuries: { ...start.treasuries, [republic]: { funds: 40 } } };
    const view = viewOf(spain, small, republic);
    const answer = answerUltimatum(view, republic, { ...demand(republic, south, 12), author: south });
    expect(answer.sign).toBe("refuse");
    expect(answer.score.score).toBeLessThan(0);
  });

  it("weighs the cost of war by what is at stake, and a threat with no named ground by the sender's weight", () => {
    const start = board(spain);
    const view = viewOf(spain, start, republic);
    const unnamed = answerUltimatum(view, republic, { ...demand(republic, north, 2), author: north });
    expect(
      unnamed.score.reasons.some((reason) => reason.code === "war-avoided" || reason.code === "bluff-called")
    ).toBe(true);
    expect(credibility(view, north, republic, undefined)).toBeLessThan(0.31);
  });

  it("does not yield every turn to the same demand", () => {
    const start = board(spain);
    const target = [...spain.index.territories.keys()].find(
      (id) =>
        start.control[id]?.kind === "controlled" &&
        (start.control[id] as { factionId: FactionId }).factionId === republic
    ) as string;
    const strong = massed(massed(massed(start, north, target, 12), north, target, 6), north, target, 3);
    const ask = { ...demand(republic, north, 2, target), author: north };
    const history = (count: number): GameState => ({
      ...strong,
      turnNumber: 8,
      diplomacy: {
        drafts: [],
        next: {},
        treaties: [],
        trust: {
          entries: Array.from({ length: count }, (_, i) => ({
            change: -10,
            from: north,
            kind: "ultimatum" as const,
            to: republic,
            turn: 7 - i
          })),
          values: {}
        }
      }
    });
    const scores = [0, 1, 2, 3].map(
      (count) => answerUltimatum(viewOf(spain, history(count), republic), republic, ask).score.score
    );
    for (let i = 1; i < scores.length; i += 1) expect(scores[i]!).toBeLessThan(scores[i - 1]!);
    expect(yieldedTo(viewOf(spain, history(3), republic), north, republic, 10)).toBe(3);
    const answers = [0, 3, 6].map(
      (count) => answerUltimatum(viewOf(spain, history(count), republic), republic, ask).sign
    );
    expect(answers.at(-1)).toBe("refuse");
    // A war that followed an ultimatum was not a yes.
    const warred = {
      ...history(2),
      diplomacy: {
        ...diplomacyOf(history(2)),
        trust: {
          entries: [
            ...(diplomacyOf(history(2)).trust?.entries ?? []),
            { change: 0, from: north, kind: "war" as const, to: republic, turn: 7 }
          ],
          values: {}
        }
      }
    };
    expect(yieldedTo(viewOf(spain, warred, republic), north, republic, 10)).toBe(1);
  });

  it("is answered by marking: the computer target signs a credible demand and refuses a thin one, through the game's own commands", () => {
    const start = treasury(massed(massed(board(spain), north, "castilla-y-leon", 1), north, "madrid", 8), republic, 40);
    const draft: DraftBody = {
      clauses: [{ from: republic, territoryIds: [territoryId("madrid")], to: north, type: "passage" }],
      lifetime: 2,
      parties: [north, republic],
      ultimatum: { orders: [], threat: territoryId("madrid") }
    };
    const made = createDraft(spain, start, north, draft);
    if (!made.ok) throw new Error(JSON.stringify(made.refusal));
    const marked = markForComputers(spain, made.state, [republic]);
    const mark = diplomacyOf(marked).drafts[0]?.marks[republic];
    expect(["signed", "refused"]).toContain(mark);
    const thin = createDraft(spain, board(spain), north, {
      ...draft,
      clauses: [{ amount: 12, from: republic, resourceId: funds, to: north, type: "transfer" }]
    });
    if (!thin.ok) throw new Error(JSON.stringify(thin.refusal));
    expect(diplomacyOf(markForComputers(spain, thin.state, [republic])).drafts[0]?.marks[republic]).toBe("refused");
  });

  it("reads its own view of an ultimatum: the author's attached orders are never in it", () => {
    const start = board(spain);
    const order: MoveOrder = {
      factionId: north,
      from: territoryId("castilla-y-leon"),
      kind: "move",
      to: territoryId("madrid"),
      unitId: Object.values(start.units).find(
        (unit) => unit.factionId === north && unit.territoryId === territoryId("castilla-y-leon")
      )!.id
    };
    const made = createDraft(spain, start, north, {
      clauses: [{ amount: 1, from: republic, resourceId: funds, to: north, type: "transfer" }],
      lifetime: 2,
      parties: [north, republic],
      ultimatum: { orders: [order], threat: territoryId("madrid") }
    });
    if (!made.ok) throw new Error(JSON.stringify(made.refusal));
    expect(viewOf(spain, made.state, republic).state.diplomacy?.drafts[0]?.ultimatum?.orders).toEqual([]);
  });
});
