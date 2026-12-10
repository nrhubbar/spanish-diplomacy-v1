import { describe, expect, it } from "vitest";
import { draftForComputers, giveable, proposals } from "../../../main/ai/diplomacy/draft";
import { treatyViewFor } from "../../../main/ai/diplomacy/facts";
import { scoreTreaty } from "../../../main/ai/diplomacy/score";
import { checkDraftBody } from "../../../main/engine/diplomacy/drafts";
import { diplomacyOf } from "../../../main/engine/diplomacy/state";
import type { FactionId, GameState, ItemId } from "../../../main/engine/types";
import { seededRandom } from "../../../main/engine/random";
import { board, body, f, spainScenario } from "./support";

const spain = spainScenario();
const [republic, north, south] = [f("republic"), f("north"), f("south")];
const tradeable = (spain.manifest?.items ?? []).filter((item) => item.kind === "common" && item.tradeable);
const [first, second] = [tradeable[0]!.id, tradeable[1]!.id];

/** The board with sides' finished items set. */
function holding(
  state: GameState,
  held: Readonly<Record<string, readonly (ItemId | { readonly bypassed: ItemId })[]>>
): GameState {
  const factions = { ...state.manifest!.factions };
  for (const [side, items] of Object.entries(held)) {
    const entry = factions[side as FactionId]!;
    factions[side as FactionId] = {
      ...entry,
      done: Object.fromEntries(
        items.map((item) =>
          typeof item === "string"
            ? [item, { count: 1, turn: 0 }]
            : [item.bypassed, { bypassed: true as const, count: 1, turn: 0 }]
        )
      )
    };
  }
  return { ...state, manifest: { ...state.manifest!, factions } };
}

describe("trading a finished item", () => {
  const give = (from: FactionId, to: FactionId, itemId: ItemId) => ({ from, itemId, to, type: "give-item" as const });

  it("values an item by its table price, to the receiver, and a small cost to the giver", () => {
    const state = holding(board(spain), { [north]: [first] });
    const asked = scoreTreaty(
      treatyViewFor(spain, state, south),
      south,
      body([north, south], [give(north, south, first)])
    );
    const given = scoreTreaty(
      treatyViewFor(spain, state, north),
      north,
      body([north, south], [give(north, south, first)])
    );
    expect(asked.reasons.find((reason) => reason.code === "clause")?.amount).toBeGreaterThan(0);
    expect(given.reasons.find((reason) => reason.code === "clause")?.amount).toBeLessThan(0);
    expect(Math.abs(given.reasons.find((reason) => reason.code === "clause")?.amount ?? 0)).toBeLessThan(
      asked.reasons.find((reason) => reason.code === "clause")?.amount ?? 0
    );
    // An item the scenario does not have is worth nothing.
    expect(
      scoreTreaty(
        treatyViewFor(spain, state, south),
        south,
        body([north, south], [give(north, south, "nothing" as ItemId)])
      ).reasons.some((reason) => reason.code === "clause")
    ).toBe(false);
    // A third side gains and loses nothing by it.
    expect(
      scoreTreaty(
        treatyViewFor(spain, state, republic),
        republic,
        body([north, south], [give(north, south, first)])
      ).reasons.some((reason) => reason.code === "clause")
    ).toBe(false);
  });

  it("offers only an item it holds finished, not bypassed, that the receiver lacks", () => {
    const state = holding(board(spain), { [north]: [first, { bypassed: second }], [south]: [] });
    const view = treatyViewFor(spain, state, north);
    expect(giveable(view, north, south)).toEqual([first]);
    expect(
      giveable(treatyViewFor(spain, holding(state, { [north]: [first], [south]: [first] }), north), north, south)
    ).toEqual([]);
    expect(giveable(view, south, north)).toEqual([]);
  });

  it("proposes a swap or a sale between friends, and each proposal is one the engine accepts", () => {
    const friendly = {
      ...holding(board(spain), { [north]: [first], [south]: [second] }),
      diplomacy: {
        drafts: [],
        next: {},
        treaties: [],
        trust: { entries: [], values: { "north>south": 70, "south>north": 70 } }
      }
    } as GameState;
    const view = treatyViewFor(spain, friendly, north);
    const rules = spain.ai.diplomacy!;
    expect(
      proposals(view, rules, north, south, 6, false).some((draft) =>
        draft.clauses.some((clause) => clause.type === "give-item")
      )
    ).toBe(false);
    const swaps = proposals(view, rules, north, south, 6, true).filter((draft) =>
      draft.clauses.some((clause) => clause.type === "give-item")
    );
    expect(swaps.length).toBeGreaterThan(0);
    for (const draft of swaps) expect(checkDraftBody(spain, friendly, north, draft)).toBeUndefined();
    const sale = holding(friendly, { [north]: [first], [south]: [] });
    const sales = proposals(treatyViewFor(spain, sale, north), rules, north, south, 6, true).filter((draft) =>
      draft.clauses.some((clause) => clause.type === "give-item")
    );
    for (const draft of sales) expect(draft.clauses.some((clause) => clause.type === "transfer")).toBe(true);
  });

  it("is rare: over many draws only some turns weigh an item", () => {
    const friendly = {
      ...holding(board(spain), { [north]: [first], [south]: [second] }),
      diplomacy: {
        drafts: [],
        next: {},
        treaties: [],
        trust: { entries: [], values: { "north>south": 70, "south>north": 70 } }
      }
    } as GameState;
    let traded = 0;
    for (let seed = 1; seed <= 40; seed += 1) {
      const result = draftForComputers({
        computers: [north, south],
        history: {},
        orders: {},
        random: (index) => seededRandom(seed * 31 + index),
        scenario: spain,
        state: friendly
      });
      if (diplomacyOf(result.state).drafts.some((draft) => draft.clauses.some((clause) => clause.type === "give-item")))
        traded += 1;
    }
    expect(traded).toBeLessThan(25);
  });
});
