import { beforeAll, describe, expect, it } from "vitest";
import { loadDiplomacyWords } from "../../main/presentation/diplomacy/treatyWords";
import { markForComputers, standInMark } from "../../main/ai/treatyMark";
import { clauseText, diplomacyRefusalText, failureText, itemName } from "../../main/presentation/diplomacy/treaties";
import { describeSystemOutcome } from "../../main/presentation/report/system/describe";
import type { Clause, DiplomacyRefusal, DiplomacyTurnOutcome, TreatyDraft } from "../../main/engine/types";
import { diplomacyOf } from "../../main/engine/diplomacy/state";
import { territory, withoutManifest } from "../support/support";
import {
  body,
  drafted,
  funds,
  manpower,
  north,
  republic,
  south,
  start,
  transfer,
  withTreasury,
  world
} from "./fixture";

const scenario = world();
/** The same game without a Manifest block: it knows no item by name. */
const bare = withoutManifest(scenario);
const place = territory("madrid");

beforeAll(async () => {
  await loadDiplomacyWords();
});

describe("clauses in words", () => {
  const cases: readonly (readonly [Clause, string])[] = [
    [transfer(republic, north, 5), "Republican Government gives Northern Insurgent Command 5 Funds."],
    [
      {
        from: north,
        subTerritoryId: scenario.index.subTerritoriesByTerritory.get(territory("la-rioja"))![0]!.id,
        territoryId: territory("la-rioja"),
        to: republic,
        type: "hand-ground"
      },
      "Northern Insurgent Command hands La Rioja over to Republican Government."
    ],
    [
      { from: north, territoryId: territory("la-rioja"), to: republic, type: "hand-ground" },
      "Northern Insurgent Command hands La Rioja over to Republican Government."
    ],
    [
      { from: republic, itemId: "anti-tank-guns", to: north, type: "give-item" },
      "Republican Government gives Northern Insurgent Command Anti-tank guns."
    ],
    [
      {
        from: north,
        territoryIds: [territory("castilla-y-leon"), territory("galicia")],
        to: republic,
        type: "passage"
      },
      "Republican Government has Military Access to Castilla y León and Galicia, held by Northern Insurgent Command: its units may march through and stay there as guests."
    ],
    [
      { a: republic, b: north, type: "trade-agreement" },
      "Republican Government and Northern Insurgent Command trade with each other, each gaining a share of the smaller income."
    ],
    [
      { amount: 2, from: republic, resourceId: manpower, to: north, type: "subsidy" },
      "Republican Government pays Northern Insurgent Command 2k Manpower every turn."
    ],
    [
      { members: [republic, north, south], type: "non-aggression" },
      "Republican Government, Northern Insurgent Command and Southern Insurgent Command will not attack each other."
    ],
    [
      { attackers: [republic, north], territoryId: place, turn: 3, type: "joint-attack" },
      "Republican Government and Northern Insurgent Command will attack Madrid on turn 3."
    ],
    [
      {
        action: { kind: "attack", territoryId: place },
        actor: north,
        amount: 1,
        payer: south,
        resourceId: funds,
        turn: 2,
        type: "act-for-me"
      },
      "Southern Insurgent Command pays Northern Insurgent Command 1 Funds if Northern Insurgent Command attacks Madrid on turn 2."
    ],
    [
      {
        action: { kind: "raid", territoryId: place },
        actor: north,
        amount: 1,
        payer: south,
        resourceId: funds,
        turn: 2,
        type: "act-for-me"
      },
      "Southern Insurgent Command pays Northern Insurgent Command 1 Funds if Northern Insurgent Command raids Madrid on turn 2."
    ],
    [
      {
        action: { kind: "stay-out", territoryId: place },
        actor: north,
        amount: 1,
        payer: south,
        resourceId: funds,
        turn: 2,
        type: "act-for-me"
      },
      "Southern Insurgent Command pays Northern Insurgent Command 1 Funds if Northern Insurgent Command stays out of Madrid on turn 2."
    ],
    [{ pactId: "p1", party: republic, type: "leave-pact" }, "Republican Government leaves the pact."],
    [
      { secret: true, shown: north, type: "open-books", viewer: republic },
      "Secret: Republican Government may see Northern Insurgent Command's treasury, build lists and training."
    ]
  ];

  it.each(cases)("%j", (clause, text) => {
    expect(clauseText(scenario, clause)).toBe(text);
  });

  it("never shows an id", () => {
    expect(itemName(scenario, "anti-tank-guns")).toBe("Anti-tank guns");
    // A scenario without the item, or a clause naming an id it does not hold, says the neutral word.
    expect(itemName(bare, "anti-tank-guns")).toBe("an item");
    expect(itemName(scenario, "no-such-item-here")).toBe("an item");
    const give: Clause = { from: republic, itemId: "no-such-item-here", to: north, type: "give-item" };
    expect(clauseText(scenario, give)).toBe("Republican Government gives Northern Insurgent Command an item.");
    expect(clauseText(bare, cases.find(([clause]) => clause.type === "give-item")![0])).toBe(
      "Republican Government gives Northern Insurgent Command an item."
    );
    for (const [clause] of cases) expect(clauseText(scenario, clause)).not.toMatch(/p1|[a-z]+-[a-z]+-[a-z]+/u);
    for (const text of [clauseText(scenario, give), clauseText(bare, give)])
      expect(text).not.toMatch(/no-such-item-here/u);
  });
});

describe("outcomes in words", () => {
  const lines = (outcome: DiplomacyTurnOutcome): string => describeSystemOutcome(outcome, { scenario });
  const note: Clause = { members: [republic, north], type: "non-aggression" };

  it("words every kind", () => {
    expect(
      lines({ clauses: [note], endTurn: 4, kind: "treaty-signed", parties: [republic, north], treatyId: "t1" })
    ).toBe(
      "Republican Government and Northern Insurgent Command signed a treaty, in force until turn 4. Republican Government and Northern Insurgent Command will not attack each other."
    );
    expect(
      lines({ clauses: [note], endTurn: 4, kind: "treaty-announced", parties: [republic, north], treatyId: "t1" })
    ).toMatch(/^Republican Government and Northern Insurgent Command signed a treaty/u);
    expect(
      lines({
        draftId: "d1",
        kind: "treaty-failed",
        marks: { [republic]: "signed", [north]: "refused", [south]: "unmarked" },
        parties: [republic, north, south],
        reason: { code: "not-signed" }
      })
    ).toBe(
      "The treaty between Republican Government, Northern Insurgent Command and Southern Insurgent Command fell through: not every side signed it. Republican Government signed, Northern Insurgent Command refused and Southern Insurgent Command left it unmarked."
    );
    expect(
      lines({
        amount: 5,
        cause: "transfer",
        from: republic,
        kind: "treaty-payment",
        resourceId: funds,
        to: north,
        treatyId: "t1"
      })
    ).toBe("Republican Government paid Northern Insurgent Command 5 Funds.");
    expect(
      lines({
        amount: 5,
        cause: "subsidy",
        from: republic,
        kind: "treaty-payment",
        resourceId: funds,
        to: north,
        treatyId: "t1"
      })
    ).toBe("Republican Government paid Northern Insurgent Command 5 Funds under a treaty.");
    expect(
      lines({
        amount: 5,
        cause: "act-for-me",
        from: republic,
        kind: "treaty-payment",
        resourceId: funds,
        to: north,
        treatyId: "t1"
      })
    ).toBe("Republican Government paid Northern Insurgent Command 5 Funds for what was asked.");
    expect(
      lines({
        amount: 4,
        cause: "trade-agreement",
        kind: "treaty-payment",
        resourceId: funds,
        to: north,
        treatyId: "t1"
      })
    ).toBe("Northern Insurgent Command gained 4 Funds from a trade agreement.");
    expect(
      lines({ amount: 5, from: republic, kind: "treaty-payment-missed", resourceId: funds, to: north, treatyId: "t1" })
    ).toBe("Republican Government could not pay Northern Insurgent Command 5 Funds under a treaty.");
    expect(lines({ from: republic, itemId: "anti-tank-guns", kind: "treaty-item", to: north, treatyId: "t1" })).toBe(
      "Northern Insurgent Command received Anti-tank guns from Republican Government."
    );
    expect(
      describeSystemOutcome(
        { from: republic, itemId: "anti-tank-guns", kind: "treaty-item", to: north, treatyId: "t1" },
        { scenario: bare }
      )
    ).toBe("Northern Insurgent Command received an item from Republican Government.");
    expect(lines({ from: republic, itemId: "no-such-item-here", kind: "treaty-item", to: north, treatyId: "t1" })).toBe(
      "Northern Insurgent Command received an item from Republican Government."
    );
    expect(
      lines({ actor: north, clause: 0, delivered: true, kind: "treaty-action", payer: south, treatyId: "t1" })
    ).toBe("Northern Insurgent Command did what Southern Insurgent Command asked.");
    expect(
      lines({ actor: north, clause: 0, delivered: false, kind: "treaty-action", payer: south, treatyId: "t1" })
    ).toBe(
      "Northern Insurgent Command did not do what Southern Insurgent Command asked. The payment went back to Southern Insurgent Command."
    );
    expect(lines({ kind: "treaty-ended", parties: [republic, north], treatyId: "t1" })).toBe(
      "The treaty between Republican Government and Northern Insurgent Command has ended."
    );
  });

  it("words every reason a draft failed", () => {
    expect(failureText(scenario, { code: "too-many-treaties", factionId: north })).toBe(
      "Northern Insurgent Command is party to too many treaties"
    );
    expect(failureText(scenario, { code: "payment-short" })).toBe("a side could not pay what it promised");
    expect(failureText(scenario, { code: "gift-cap" })).toBe("a gift was larger than the giver's income allows");
    expect(failureText(scenario, { code: "no-longer-valid", refusal: { code: "ground-not-held" } })).toBe(
      "the board changed: The giver does not hold that ground."
    );
  });

  it("words the refusals a player reads only on the treaty screens", () => {
    const refusal: DiplomacyRefusal = { code: "gift-cap", max: 3, resourceId: funds };
    expect(
      diplomacyRefusalText(
        { ...scenario, diplomacy: { ...scenario.diplomacy!, giftCap: { turnsOfIncome: 2 } } },
        refusal
      )
    ).toBe("You can give at most 3 Funds this way. A gift may not exceed the giver's income for 2 turns.");
  });
});

describe("a computer party's marks", () => {
  const board = start(scenario);
  const draftOf = (clauses: readonly Clause[], parties = [republic, south]): TreatyDraft => {
    const { state, id } = drafted(scenario, board, republic, body(parties, clauses));
    return diplomacyOf(state).drafts.find((draft) => draft.id === id)!;
  };

  it("signs what costs it nothing, or what it is paid back for, and refuses what it cannot pay or only gives", () => {
    expect(standInMark(board, south, draftOf([transfer(republic, south, 1)]))).toBe("signed");
    expect(standInMark(board, south, draftOf([{ members: [republic, south], type: "non-aggression" }]))).toBe(
      "refused"
    );
    expect(
      standInMark(
        board,
        south,
        draftOf([{ members: [republic, north], type: "non-aggression" }], [republic, north, south])
      )
    ).toBe("signed");
    for (const promise of [
      { shown: south, type: "open-books", viewer: republic },
      { attackers: [republic, south], territoryId: place, turn: 2, type: "joint-attack" }
    ] as const)
      expect(standInMark(board, south, draftOf([promise]))).toBe("refused");
    expect(standInMark(board, south, draftOf([{ shown: republic, type: "open-books", viewer: south }]))).toBe("signed");
    expect(standInMark(board, south, draftOf([transfer(south, republic, 1)]))).toBe("refused");
    expect(standInMark(board, south, draftOf([transfer(south, republic, 1), transfer(republic, south, 1)]))).toBe(
      "signed"
    );
    expect(
      standInMark(
        withTreasury(board, south, { funds: 0 }),
        south,
        draftOf([transfer(south, republic, 1), transfer(republic, south, 1)])
      )
    ).toBe("refused");
    expect(
      standInMark(
        board,
        south,
        draftOf([{ from: south, territoryIds: [territory("ceuta")], to: republic, type: "passage" }])
      )
    ).toBe("refused");
    expect(
      standInMark(
        board,
        republic,
        draftOf([{ from: south, territoryIds: [territory("ceuta")], to: republic, type: "passage" }])
      )
    ).toBe("signed");
    const request: Clause = {
      action: { kind: "attack", territoryId: territory("madrid") },
      actor: south,
      amount: 1,
      payer: republic,
      resourceId: funds,
      turn: 2,
      type: "act-for-me"
    };
    expect(standInMark(board, republic, draftOf([request]))).toBe("refused");
    expect(standInMark(board, south, draftOf([request]))).toBe("signed");
  });

  it("marks only the drafts a computer has not marked, and leaves a human's marks and a board without drafts alone", () => {
    expect(markForComputers(scenario, board, [south])).toBe(board);
    const { state, id } = drafted(scenario, board, republic, body([republic, south], [transfer(republic, south, 1)]));
    const marked = markForComputers(scenario, state, [south]);
    expect(diplomacyOf(marked).drafts[0]?.marks).toEqual({ [south]: "signed" });
    const kept = markForComputers(
      scenario,
      {
        ...marked,
        diplomacy: {
          ...diplomacyOf(marked),
          drafts: [{ ...diplomacyOf(marked).drafts[0]!, marks: { [south]: "refused", [republic]: "signed" } }]
        }
      },
      [south, republic]
    );
    expect(diplomacyOf(kept).drafts[0]?.marks).toEqual({ [south]: "refused", [republic]: "signed" });
    expect(id).toBe("republic-1");
  });
});
