import { describe, expect, it } from "vitest";
import { abandonDraft, amendDraft, createDraft, markDraft } from "../../main/engine/diplomacy/drafts";
import type { Clause, DiplomacyRefusal, DraftBody, Mark } from "../../main/engine/types";
import { faction, territory } from "../support/support";
import {
  body,
  pactOf,
  diplomacyOf,
  drafted,
  funds,
  manpower,
  marked,
  north,
  republic,
  south,
  start,
  transfer,
  withDiplomacy,
  withTreasury,
  world
} from "./fixture";

const scenario = world();
const board = start(scenario);

function refusalOf(
  draftBody: DraftBody,
  sender = republic,
  state = board,
  scene = scenario
): DiplomacyRefusal["code"] | "accepted" {
  const result = createDraft(scene, state, sender, draftBody);
  return result.ok ? "accepted" : result.refusal.code;
}

describe("drafting a treaty", () => {
  it("makes a draft with its author, parties, clauses and lifetime, and no marks", () => {
    const { id, state } = drafted(
      scenario,
      board,
      republic,
      body([republic, north], [transfer(republic, north, 5)], 3, { public: true })
    );
    expect(diplomacyOf(state).drafts).toEqual([
      {
        author: republic,
        clauses: [transfer(republic, north, 5)],
        id,
        lifetime: 3,
        marks: {},
        parties: [republic, north],
        public: true,
        revision: 1
      }
    ]);
  });

  it("keeps a game that never drafts exactly as it was", () => {
    expect(board.diplomacy).toBeUndefined();
    expect(withDiplomacy(board, { drafts: [], next: {}, treaties: [] })).toEqual(board);
  });

  it("refuses a scenario without diplomacy", () => {
    expect(
      refusalOf(body([republic, north], [transfer(republic, north, 1)]), republic, board, {
        ...scenario,
        diplomacy: undefined
      } as never)
    ).toBe("no-diplomacy");
  });

  it("refuses a forged draft: a sender who is not a party, an unknown or repeated side, too few or too many sides", () => {
    const one = [transfer(republic, north, 1)];
    expect(refusalOf(body([north, south], [transfer(north, south, 1)]))).toBe("not-a-party");
    expect(refusalOf(body([republic, faction("nowhere")], one))).toBe("clause-party-unknown");
    expect(refusalOf(body([republic, republic], one))).toBe("duplicate-party");
    expect(refusalOf(body([republic], one))).toBe("too-few-parties");
    const small = world({ limits: { ...scenario.diplomacy!.limits, maxParties: 2 } });
    expect(refusalOf(body([republic, north, south], one), republic, start(small), small)).toBe("too-many-parties");
  });

  it("refuses an empty, oversized or wrongly timed draft", () => {
    const gift = transfer(republic, north, 1);
    expect(refusalOf(body([republic, north], []))).toBe("draft-without-clauses");
    expect(refusalOf(body([republic, north], [gift, gift, gift, gift, gift]))).toBe("too-many-clauses");
    expect(refusalOf(body([republic, north], [gift], 0))).toBe("lifetime-out-of-range");
    expect(refusalOf(body([republic, north], [gift], 6))).toBe("lifetime-out-of-range");
    expect(refusalOf(body([republic, north], [gift], 1.5))).toBe("lifetime-out-of-range");
  });

  it("refuses more open drafts than the scenario allows, for each author", () => {
    const one = body([republic, north], [transfer(republic, north, 1)]);
    let state = drafted(scenario, board, republic, one).state;
    state = drafted(scenario, state, republic, one).state;
    expect(refusalOf(one, republic, state)).toBe("too-many-drafts");
    expect(refusalOf(body([north, republic], [transfer(republic, north, 1)]), north, state)).toBe("accepted");
  });

  it("refuses a clause type the scenario does not allow", () => {
    const narrow = world({ clauses: ["non-aggression"] });
    expect(refusalOf(body([republic, north], [transfer(republic, north, 1)]), republic, board, narrow)).toBe(
      "clause-not-allowed"
    );
  });
});

/** Each clause type: one valid, and the refusals that belong to it. */
describe("every clause type, as written", () => {
  const ok = (clause: Clause, parties = [republic, north], sender = republic, state = board) =>
    refusalOf(body(parties, [clause]), sender, state);
  const place = territory("madrid");

  it("transfer: accepted for what the sender holds; refused beyond the treasury, the cap or the limits", () => {
    expect(ok(transfer(republic, north, 5))).toBe("accepted");
    expect(ok(transfer(republic, north, 5, manpower))).toBe("accepted");
    expect(ok(transfer(republic, north, 30))).toBe("gift-cap");
    expect(ok(transfer(republic, republic, 1))).toBe("clause-same-side");
    expect(ok(transfer(republic, north, 0))).toBe("amount-out-of-range");
    expect(ok(transfer(republic, north, 101))).toBe("amount-out-of-range");
    expect(ok(transfer(republic, north, 1.5))).toBe("amount-out-of-range");
    expect(ok(transfer(republic, north, 1, "gold" as never))).toBe("unknown-resource");
    expect(ok(transfer(republic, south, 1))).toBe("clause-party-unknown");
    // A sender cannot give what it does not have: its own treasury is known to it.
    expect(
      ok(transfer(republic, north, 5), [republic, north], republic, withTreasury(board, republic, { funds: 2 }))
    ).toBe("payment-not-affordable");
  });

  it("transfer: a request of another side is not judged by that side's private treasury", () => {
    const poor = withTreasury(board, north, { funds: 0 });
    expect(ok(transfer(north, republic, 5), [republic, north], republic, poor)).toBe("accepted");
  });

  it("transfer: a gift is capped by the giver's income net of what comes back", () => {
    expect(ok(transfer(republic, north, 22))).toBe("gift-cap");
    expect(refusalOf(body([republic, north], [transfer(republic, north, 22), transfer(north, republic, 15)]))).toBe(
      "accepted"
    );
    expect(refusalOf(body([republic, north], [transfer(south, north, 5)]), republic)).toBe("clause-party-unknown");
  });

  it("hand-ground: the giver must hold the part and have no units in it", () => {
    const part = {
      from: north,
      subTerritoryId: "la-rioja-sub" as never,
      territoryId: territory("la-rioja"),
      to: republic,
      type: "hand-ground"
    } as const;
    const real = scenario.index.subTerritoriesByTerritory.get(territory("la-rioja"))![0]!.id;
    const held = { ...part, subTerritoryId: real };
    expect(ok(held, [republic, north])).toBe("accepted");
    expect(ok({ ...held, from: republic, to: north })).toBe("ground-not-held");
    expect(ok({ ...held, subTerritoryId: undefined } as never)).toBe("unknown-territory");
    expect(ok(part as never)).toBe("unknown-territory");
    expect(ok({ ...held, territoryId: "atlantis" as never })).toBe("unknown-territory");
    expect(ok({ ...held, to: north })).toBe("clause-same-side");
    const garrisoned = {
      ...held,
      territoryId: territory("navarra"),
      subTerritoryId: scenario.index.subTerritoriesByTerritory.get(territory("navarra"))![0]!.id
    };
    expect(ok(garrisoned)).toBe("ground-garrisoned");
  });

  it("passage: only through ground the grantor holds whole, a few territories", () => {
    const passage = {
      from: north,
      territoryIds: [territory("castilla-y-leon")],
      to: republic,
      type: "passage"
    } as const;
    expect(ok(passage)).toBe("accepted");
    expect(ok({ ...passage, territoryIds: [territory("madrid")] })).toBe("passage-not-held");
    expect(ok({ ...passage, territoryIds: [territory("asturias")] })).toBe("passage-not-held");
    expect(ok({ ...passage, territoryIds: [] })).toBe("too-many-territories");
    expect(ok({ ...passage, territoryIds: [territory("galicia"), territory("navarra"), territory("la-rioja")] })).toBe(
      "too-many-territories"
    );
    expect(ok({ ...passage, territoryIds: [territory("galicia"), territory("galicia")] })).toBe("unknown-territory");
    expect(ok({ ...passage, territoryIds: ["atlantis" as never] })).toBe("unknown-territory");
    expect(ok({ ...passage, to: north })).toBe("clause-same-side");
  });

  it("trade agreement: linked sides, at most the scenario's number each", () => {
    const trade = { a: republic, b: north, type: "trade-agreement" } as const;
    expect(ok(trade)).toBe("accepted");
    expect(ok({ a: republic, b: republic, type: "trade-agreement" })).toBe("clause-same-side");
    expect(refusalOf(body([republic, north, south], [trade, { a: republic, b: south, type: "trade-agreement" }]))).toBe(
      "too-many-trade-agreements"
    );
    const far = { a: north, b: south, type: "trade-agreement" } as const;
    const portless = {
      ...board,
      subTerritories: Object.fromEntries(
        Object.entries(board.subTerritories).map(([key, site]) => [key, { ...site, port: 0 }])
      )
    };
    expect(ok(far, [north, south], north, portless)).toBe("trade-not-linked");
    expect(ok(trade, [republic, north], republic, portless)).toBe("accepted");
    const anywhere = world({ trade: { ...scenario.diplomacy!.trade, link: "any" } });
    expect(refusalOf(body([north, south], [far]), north, start(anywhere), anywhere)).toBe("accepted");
    const inForce = withDiplomacy(board, {
      drafts: [],
      next: { [republic]: 2 },
      treaties: [
        { author: republic, clauses: [trade], endTurn: 4, id: "t1", parties: [republic, north], signedTurn: 1 }
      ]
    });
    expect(ok(trade, [republic, north], republic, inForce)).toBe("too-many-trade-agreements");
  });

  it("subsidy: a recurring payment the payer can make", () => {
    const subsidy = { amount: 3, from: republic, resourceId: funds, to: north, type: "subsidy" } as const;
    expect(ok(subsidy)).toBe("accepted");
    expect(ok({ ...subsidy, amount: 30 })).toBe("gift-cap");
    expect(ok({ ...subsidy, from: south })).toBe("clause-party-unknown");
  });

  it("non-aggression, joint attack, leave a pact and open books: shape only", () => {
    expect(ok({ members: [republic, north], type: "non-aggression" })).toBe("accepted");
    expect(ok({ members: [republic], type: "non-aggression" })).toBe("too-few-parties");
    expect(ok({ members: [republic, republic], type: "non-aggression" })).toBe("too-few-parties");
    const attack = { attackers: [republic, north], territoryId: place, turn: 2, type: "joint-attack" } as const;
    expect(ok(attack)).toBe("accepted");
    expect(ok({ ...attack, turn: 0 })).toBe("turn-out-of-range");
    expect(ok({ ...attack, turn: 9 })).toBe("turn-out-of-range");
    expect(ok({ ...attack, territoryId: "atlantis" as never })).toBe("unknown-territory");
    expect(ok({ ...attack, attackers: [republic] })).toBe("too-few-parties");
    expect(ok({ pactId: "p1", party: republic, type: "leave-pact" })).toBe("pact-unknown");
    const pact = withDiplomacy(board, { drafts: [], next: {}, pacts: [pactOf("p1", [republic, south])], treaties: [] });
    expect(ok({ pactId: "p1", party: republic, type: "leave-pact" }, [republic, north], republic, pact)).toBe(
      "accepted"
    );
    // Another side's pacts are not the sender's to know: that clause is judged at reveal.
    expect(ok({ pactId: "p1", party: north, type: "leave-pact" }, [republic, north], republic, pact)).toBe("accepted");
    expect(ok({ pactId: "p1", party: north, type: "leave-pact" }, [republic, north], north, pact)).toBe("pact-unknown");
    const treaty = withDiplomacy(board, {
      drafts: [],
      next: {},
      treaties: [
        {
          author: republic,
          clauses: [{ members: [republic, south], type: "non-aggression" }],
          endTurn: 4,
          id: "republic-t1",
          parties: [republic, south],
          signedTurn: 1
        }
      ]
    });
    expect(
      ok({ pactId: "republic-t1", party: republic, type: "leave-pact" }, [republic, north], republic, treaty)
    ).toBe("accepted");
    expect(ok({ shown: north, type: "open-books", viewer: republic })).toBe("accepted");
    expect(ok({ shown: republic, type: "open-books", viewer: republic })).toBe("clause-same-side");
  });

  it("act for me: a payment on an action, on a turn within the treaty", () => {
    const act = {
      action: { kind: "attack", territoryId: place },
      actor: north,
      amount: 4,
      payer: republic,
      resourceId: funds,
      turn: 2,
      type: "act-for-me"
    } as const;
    expect(ok(act)).toBe("accepted");
    expect(ok({ ...act, turn: 4 })).toBe("turn-out-of-range");
    // Everything starts the turn after signing.
    expect(ok({ ...act, turn: 1 })).toBe("turn-out-of-range");
    expect(ok({ ...act, actor: republic })).toBe("clause-same-side");
    expect(ok({ ...act, action: { kind: "raid", territoryId: "atlantis" as never } })).toBe("unknown-territory");
    expect(ok({ ...act, amount: 40 })).toBe("gift-cap");
    expect(ok(act, [republic, north], republic, withTreasury(board, republic, { funds: 1 }))).toBe(
      "payment-not-affordable"
    );
    expect(
      ok(
        { ...act, actor: republic, payer: north },
        [republic, north],
        republic,
        withTreasury(board, north, { funds: 0 })
      )
    ).toBe("accepted");
  });
});

describe("amending, marking and abandoning", () => {
  const gift = body([republic, north], [transfer(republic, north, 5)]);
  const { id, state: open } = drafted(scenario, board, republic, gift);
  const fewer = body([republic, north], [transfer(republic, north, 3)]);

  it("lets any party amend, clears every mark and keeps the author", () => {
    const signedBoth = marked(open, id, { [north]: "signed", [republic]: "signed" });
    const amended = amendDraft(
      scenario,
      signedBoth,
      north,
      id,
      body([north, republic], [transfer(republic, north, 3)]),
      new Set(),
      1
    );
    expect(amended.ok && diplomacyOf(amended.state).drafts[0]).toMatchObject({
      author: republic,
      marks: {},
      parties: [north, republic]
    });
  });

  it("leaves the marks when nothing changed", () => {
    const signedOne = marked(open, id, { [north]: "signed" });
    const same = amendDraft(scenario, signedOne, republic, id, gift, new Set(), 1);
    expect(same.ok && same.state).toBe(signedOne);
  });

  it("refuses amending when another party has committed, by a stranger, to take the author out, or to something forged", () => {
    const codeOf = (result: ReturnType<typeof amendDraft>) => (result.ok ? "accepted" : result.refusal.code);
    expect(codeOf(amendDraft(scenario, open, republic, id, fewer, new Set([north]), 1))).toBe("draft-locked");
    expect(codeOf(amendDraft(scenario, open, republic, id, fewer, new Set([republic]), 1))).toBe("accepted");
    expect(
      codeOf(amendDraft(scenario, open, south, id, body([south, north], [transfer(south, north, 1)]), new Set(), 1))
    ).toBe("draft-unknown");
    expect(
      codeOf(amendDraft(scenario, open, north, id, body([north, south], [transfer(north, south, 1)]), new Set(), 1))
    ).toBe("not-author");
    expect(
      codeOf(
        amendDraft(
          scenario,
          open,
          republic,
          id,
          body([republic, north], [transfer(republic, north, 500)]),
          new Set(),
          1
        )
      )
    ).toBe("amount-out-of-range");
    expect(codeOf(amendDraft(scenario, open, republic, "nobody-99", fewer, new Set(), 1))).toBe("draft-unknown");
  });

  it("marks only for the sender's own side and only a known mark; the last abandonment removes the draft", () => {
    const codeOf = (result: ReturnType<typeof markDraft>) => (result.ok ? "accepted" : result.refusal.code);
    expect(codeOf(markDraft(open, south, id, "signed", 1))).toBe("draft-unknown");
    expect(codeOf(markDraft(open, republic, "nobody-99", "signed", 1))).toBe("draft-unknown");
    expect(codeOf(markDraft(open, republic, id, "maybe" as Mark, 1))).toBe("mark-unknown");
    const one = marked(open, id, { [republic]: "abandoned" });
    expect(diplomacyOf(one).drafts[0]?.marks).toEqual({ [republic]: "abandoned" });
    expect(diplomacyOf(marked(open, id, { [republic]: "abandoned", [north]: "abandoned" })).drafts).toEqual([]);
    const changed = marked(open, id, { [republic]: "abandoned", [north]: "signed" });
    expect(diplomacyOf(changed).drafts).toHaveLength(1);
  });

  it("lets only the author abandon a draft, and a stranger does not learn it exists", () => {
    const codeOf = (result: ReturnType<typeof abandonDraft>) => (result.ok ? "accepted" : result.refusal.code);
    expect(codeOf(abandonDraft(open, north, id))).toBe("not-author");
    expect(codeOf(abandonDraft(open, south, id))).toBe("draft-unknown");
    const gone = abandonDraft(open, republic, id);
    expect(gone.ok && diplomacyOf(gone.state).drafts).toEqual([]);
  });
});
