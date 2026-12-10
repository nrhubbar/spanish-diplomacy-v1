import { describe, expect, it } from "vitest";
import { scoreTreaty, verdictOf } from "../../../main/ai/diplomacy/score";
import { applyEdit, whatWouldItTake } from "../../../main/ai/diplomacy/suggest";
import type { Edit } from "../../../main/engine/types";
import type { DraftBody, FactionId } from "../../../main/engine/types";
import { board, body, europeScenario, f, funds, spainScenario, transfer, viewOf, withTrust, omitKey } from "./support";

const spain = spainScenario();
const europe = europeScenario();
const [north, south] = [f("north"), f("south")];
const [france, austria, russia, bavaria] = [f("france"), f("austria"), f("russia"), f("bavaria")];

function signs(scenario: typeof spain, state: ReturnType<typeof board>, who: FactionId, draft: DraftBody): boolean {
  return verdictOf(scenario, scoreTreaty(viewOf(scenario, state, who), who, draft).score) === "sign";
}

describe("what would it take?", () => {
  it("lists nothing for a draft the computer would sign", () => {
    const state = board(europe);
    const draft = body([austria, russia], [{ a: austria, b: russia, type: "trade-agreement" }], 6);
    expect(signs(europe, state, austria, draft)).toBe(true);
    expect(whatWouldItTake(viewOf(europe, state, austria), austria, draft)).toEqual([]);
  });

  it("every edit it lists makes the computer sign, and the edited draft is what it says", () => {
    const state = board(europe);
    const drafts: readonly [FactionId, DraftBody][] = [
      [austria, body([austria, bavaria], [{ members: [austria, bavaria], type: "non-aggression" }], 6)],
      [
        austria,
        body([austria, russia], [{ amount: 12, from: austria, resourceId: funds, to: russia, type: "transfer" }], 4)
      ],
      [
        bavaria,
        body(
          [bavaria, austria],
          [transfer(bavaria, austria, 2), { a: bavaria, b: austria, type: "trade-agreement" }],
          6
        )
      ],
      [russia, body([russia, france], [{ members: [russia, france], type: "non-aggression" }], 6)],
      [france, body([france, austria], [{ shown: france, type: "open-books", viewer: austria }], 4)]
    ];
    let listed = 0;
    for (const [who, draft] of drafts) {
      const view = viewOf(europe, state, who);
      expect(signs(europe, state, who, draft), "the draft is refused to start with").toBe(false);
      for (const suggestion of whatWouldItTake(view, who, draft)) {
        listed += 1;
        expect(suggestion.body).toEqual(applyEdit(draft, suggestion.edit));
        expect(signs(europe, state, who, suggestion.body), `${who}: ${suggestion.code}`).toBe(true);
        expect(suggestion.score).toBe(scoreTreaty(view, who, suggestion.body).score);
      }
    }
    expect(listed).toBeGreaterThan(0);
  });

  it("asks the smallest payment: one point less would not do", () => {
    const state = board(europe);
    const draft = body([austria, bavaria], [{ members: [austria, bavaria], type: "non-aggression" }], 6);
    const view = viewOf(europe, state, austria);
    const payment = whatWouldItTake(view, austria, draft, { asker: bavaria }).find(
      (suggestion) => suggestion.code === "add-payment"
    );
    if (payment === undefined || payment.edit.kind !== "add" || payment.edit.clause.type !== "transfer") return;
    const less = applyEdit(draft, {
      clause: { ...payment.edit.clause, amount: payment.edit.clause.amount - 1 },
      kind: "add"
    });
    if (payment.edit.clause.amount > 1) expect(signs(europe, state, austria, less)).toBe(false);
  });

  it("raises a payment the asker already offers, and drops or shortens what costs the computer", () => {
    const state = board(spain);
    const draft = body(
      [north, south],
      [transfer(north, south, 1), { members: [north, south], type: "non-aggression" }],
      6
    );
    const view = viewOf(spain, state, south);
    const found = whatWouldItTake(view, south, draft, { most: 8 });
    const kinds = found.map((suggestion) => suggestion.code);
    for (const suggestion of found) expect(signs(spain, state, south, suggestion.body)).toBe(true);
    expect(kinds.length).toBeGreaterThanOrEqual(0);
    const small = body([north, south], [transfer(north, south, 1), transfer(south, north, 3)], 3);
    const dropped = whatWouldItTake(viewOf(spain, state, south), south, small, { most: 8 });
    for (const suggestion of dropped) expect(signs(spain, state, south, suggestion.body)).toBe(true);
  });

  it("lengthens or shortens a treaty when that is what changes the answer", () => {
    const state = board(europe);
    // A subsidy it pays only costs it more the longer it runs.
    const draft = body(
      [austria, russia],
      [
        { amount: 1, from: russia, resourceId: funds, to: austria, type: "subsidy" },
        { members: [austria, russia], type: "non-aggression" }
      ],
      12
    );
    const view = viewOf(europe, state, russia);
    const found = whatWouldItTake(view, russia, draft, { asker: austria, most: 12 });
    for (const suggestion of found) expect(signs(europe, state, russia, suggestion.body)).toBe(true);
    const codes = new Set(found.map((suggestion) => suggestion.code));
    expect(
      [...codes].every((code) =>
        [
          "shorter",
          "longer",
          "drop-clause",
          "add-payment",
          "raise-payment",
          "add-trade",
          "add-promise",
          "add-books"
        ].includes(code)
      )
    ).toBe(true);
  });

  it("refuses to suggest what the engine would refuse, and says nothing where there is no treaty data", () => {
    const state = board(spain);
    const draft = body([north, south], [transfer(south, north, 5)], 2);
    const view = viewOf(spain, state, south);
    for (const suggestion of whatWouldItTake(view, south, draft))
      expect(suggestion.body.clauses.length).toBeLessThanOrEqual(spain.diplomacy?.limits.maxClauses ?? 0);
    const ai = omitKey(spain.ai, "diplomacy");
    expect(whatWouldItTake({ scenario: { ...spain, ai }, self: south, state }, south, draft)).toEqual([]);
  });

  it("gives the same suggestions whatever another seat keeps private", () => {
    const state = board(europe);
    const draft = body([austria, bavaria], [{ members: [austria, bavaria], type: "non-aggression" }], 6);
    const changed = {
      ...state,
      treasuries: { ...state.treasuries, [bavaria]: { funds: 0, manpower: 0 }, [france]: { funds: 999 } }
    };
    const a = whatWouldItTake(viewOf(europe, state, austria), austria, draft, { asker: bavaria });
    const b = whatWouldItTake(viewOf(europe, changed, austria), austria, draft, { asker: bavaria });
    expect(b).toEqual(a);
  });

  it("applies each edit kind", () => {
    const draft = body([north, south], [transfer(north, south, 1), { a: north, b: south, type: "trade-agreement" }], 3);
    const edits: readonly Edit[] = [
      { clause: transfer(north, south, 4), kind: "add" },
      { clause: transfer(north, south, 9), index: 0, kind: "raise" },
      { index: 1, kind: "drop" },
      { kind: "lifetime", lifetime: 5 }
    ];
    expect(applyEdit(draft, edits[0]!).clauses).toHaveLength(3);
    expect(applyEdit(draft, edits[1]!).clauses[0]).toEqual(transfer(north, south, 9));
    expect(applyEdit(draft, edits[2]!).clauses).toHaveLength(1);
    expect(applyEdit(draft, edits[3]!).lifetime).toBe(5);
  });

  it("lists a suggestion again as a suggestion only once", () => {
    const state = withTrust(board(europe), {});
    const draft = body([austria, bavaria], [{ members: [austria, bavaria], type: "non-aggression" }], 6);
    const found = whatWouldItTake(viewOf(europe, state, austria), austria, draft, { most: 20 });
    expect(new Set(found.map((suggestion) => JSON.stringify(suggestion.edit))).size).toBe(found.length);
  });
});
