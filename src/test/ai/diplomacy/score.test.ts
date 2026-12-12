import { describe, expect, it } from "vitest";
import { decide, estimateTreaty, scoreTreaty, verdictOf } from "../../../main/ai/diplomacy/score";
import { reasonCodes } from "../../../main/engine/types";
import type { Clause, DraftBody, FactionId } from "../../../main/engine/types";
import {
  board,
  body,
  europeScenario,
  f,
  funds,
  giveGround,
  manpower,
  spainScenario,
  territoryId,
  transfer,
  viewOf,
  withPact,
  withTrust,
  omitKey
} from "./support";

const spain = spainScenario();
const europe = europeScenario();
const [republic, north, south] = [f("republic"), f("north"), f("south")];

const scored = (draft: DraftBody, who: FactionId, state = board(spain)) =>
  scoreTreaty(viewOf(spain, state, who), who, draft);
const sumOf = (reasons: readonly { readonly amount: number }[]): number =>
  Math.round(reasons.reduce((total, reason) => total + reason.amount, 0) * 100) / 100;

describe("the treaty scorer", () => {
  it("lists reasons that add up to the score, for every clause kind", () => {
    const start = board(spain);
    const ground = [...spain.index.territories.keys()].find(
      (id) =>
        start.control[id]?.kind === "controlled" && (start.control[id] as { factionId: FactionId }).factionId === north
    ) as string;
    const drafts: readonly [string, DraftBody, FactionId][] = [
      ["transfer", body([north, south], [transfer(north, south, 3)]), south],
      ["manpower", body([north, south], [transfer(south, north, 1, manpower)]), south],
      [
        "subsidy",
        body([north, south], [{ amount: 1, from: north, resourceId: funds, to: south, type: "subsidy" }]),
        south
      ],
      [
        "hand-ground",
        body([republic, north], [{ from: north, territoryId: territoryId(ground), to: republic, type: "hand-ground" }]),
        republic
      ],
      [
        "give-item",
        body([north, south], [{ from: north, itemId: "anti-tank-guns", to: south, type: "give-item" }]),
        south
      ],
      ["passage", body([north, south], [{ from: north, to: south, type: "passage" }]), north],
      ["passage-received", body([north, south], [{ from: north, to: south, type: "passage" }]), south],
      ["trade", body([republic, north], [{ a: republic, b: north, type: "trade-agreement" }]), republic],
      ["peace", body([north, south], [{ members: [north, south], type: "non-aggression" }]), south],
      [
        "defensive",
        body([north, south], [{ members: [north, south], pact: "defensive", type: "non-aggression" }]),
        north
      ],
      [
        "coalition",
        body([north, south], [{ members: [north, south], pact: "coalition", type: "non-aggression" }]),
        north
      ],
      [
        "joint",
        body(
          [north, south],
          [{ attackers: [north, south], territoryId: territoryId("madrid"), turn: 2, type: "joint-attack" }]
        ),
        north
      ],
      [
        "joint-not-attacker",
        body(
          [north, south],
          [{ attackers: [north, south], territoryId: territoryId("madrid"), turn: 2, type: "joint-attack" }]
        ),
        republic
      ],
      [
        "act-payer",
        body(
          [north, south],
          [
            {
              action: { kind: "attack", territoryId: territoryId("madrid") },
              actor: south,
              amount: 2,
              payer: north,
              resourceId: funds,
              turn: 2,
              type: "act-for-me"
            }
          ]
        ),
        north
      ],
      [
        "act-actor",
        body(
          [north, south],
          [
            {
              action: { kind: "attack", territoryId: territoryId("madrid") },
              actor: south,
              amount: 2,
              payer: north,
              resourceId: funds,
              turn: 2,
              type: "act-for-me"
            }
          ]
        ),
        south
      ],
      [
        "act-raid",
        body(
          [north, south],
          [
            {
              action: { kind: "raid", territoryId: territoryId("madrid") },
              actor: south,
              amount: 2,
              payer: north,
              resourceId: funds,
              turn: 2,
              type: "act-for-me"
            }
          ]
        ),
        south
      ],
      [
        "stay-out",
        body(
          [north, south],
          [
            {
              action: { kind: "stay-out", territoryId: territoryId("madrid") },
              actor: south,
              amount: 2,
              payer: north,
              resourceId: funds,
              turn: 2,
              type: "act-for-me"
            }
          ]
        ),
        north
      ],
      [
        "stay-out-actor",
        body(
          [north, south],
          [
            {
              action: { kind: "stay-out", territoryId: territoryId("madrid") },
              actor: south,
              amount: 2,
              payer: north,
              resourceId: funds,
              turn: 2,
              type: "act-for-me"
            }
          ]
        ),
        south
      ],
      ["books-viewer", body([north, south], [{ shown: north, type: "open-books", viewer: south }]), south],
      ["books-shown", body([north, south], [{ shown: north, type: "open-books", viewer: south }]), north]
    ];
    for (const [name, draft, who] of drafts) {
      const result = scored(draft, who);
      expect(result.score, name).toBe(sumOf(result.reasons));
      for (const reason of result.reasons) expect(reasonCodes, name).toContain(reason.code);
      expect(
        result.reasons.every((reason) => reason.amount !== 0),
        name
      ).toBe(true);
    }
  });

  it("is deterministic: the same view and draft give the same score and reasons", () => {
    const draft = body([republic, north], [{ a: republic, b: north, type: "trade-agreement" }], 6);
    expect(scored(draft, republic)).toEqual(scored(draft, republic));
  });

  it("reads its own view only", () => {
    const state = board(spain);
    expect(() =>
      scoreTreaty(viewOf(spain, state, north), south, body([north, south], [transfer(north, south, 1)]))
    ).toThrow(/own view/u);
  });

  it("refuses to score where the scenario gives the computer players no treaty data", () => {
    const ai = omitKey(spain.ai, "diplomacy");
    const bare = { ...spain, ai };
    expect(() =>
      scoreTreaty(
        { scenario: bare, self: north, state: board(spain) },
        north,
        body([north, south], [transfer(north, south, 1)])
      )
    ).toThrow(/no computer player diplomacy/u);
  });

  it("values money at its face value, more at need, and gives a gift it cannot afford a veto", () => {
    const ask = scored(body([north, south], [transfer(north, south, 2)]), south);
    expect(ask.reasons.find((reason) => reason.code === "clause")?.amount).toBeGreaterThan(2);
    const cap = scored(body([north, south], [transfer(south, north, 5)]), south);
    expect(cap.reasons.some((reason) => reason.code === "veto-gift-cap")).toBe(true);
    expect(verdictOf(spain, cap.score)).toBe("refuse");
  });

  it("scores a treaty lower from a side it trusts less, and refuses promises with a side it distrusts", () => {
    const peace = body([republic, north], [{ members: [republic, north], type: "non-aggression" }]);
    const trusting = scored(peace, republic, withTrust(board(spain), { "republic>north": 80 })).score;
    const doubting = scored(peace, republic, withTrust(board(spain), { "republic>north": 30 })).score;
    expect(trusting).toBeGreaterThan(doubting);
    const wary = scored(peace, republic, withTrust(board(spain), { "republic>north": 15 }));
    expect(wary.reasons.some((reason) => reason.code === "veto-wary" && reason.side === north)).toBe(true);
    // Binding clauses still trade with a side it distrusts.
    const trade = scored(
      body([republic, north], [{ a: republic, b: north, type: "trade-agreement" }]),
      republic,
      withTrust(board(spain), { "republic>north": 15 })
    );
    expect(trade.reasons.some((reason) => reason.code === "veto-wary")).toBe(false);
  });

  it("marks a promise down for a side that has broken its word before", () => {
    const peace = body([north, south], [{ members: [north, south], type: "non-aggression" }]);
    const state = board(spain);
    const clean = scored(peace, south, state);
    const entries = [1, 2, 3].map((turn) => ({
      breach: "attacked" as const,
      change: -40,
      from: north,
      kind: "broke" as const,
      ref: "x",
      to: republic,
      turn
    }));
    const marked = { ...state, diplomacy: { drafts: [], next: {}, treaties: [], trust: { entries, values: {} } } };
    const after = scored(peace, south, marked);
    expect(after.score).toBeLessThan(clean.score);
    expect(after.reasons.some((reason) => reason.code === "breach-risk" && reason.side === north)).toBe(true);
  });

  it("will not attack a side it shares a pact with, and marks down a treaty with a side at war with it", () => {
    const state = withPact(board(spain), [north, south]);
    const attack = body(
      [north, republic],
      [{ attackers: [north, republic], territoryId: territoryId("ceuta"), turn: 2, type: "joint-attack" }]
    );
    expect(
      scored(attack, north, state).reasons.some((reason) => reason.code === "veto-pact" && reason.side === south)
    ).toBe(true);
    const war = {
      ...board(spain),
      diplomacy: { drafts: [], next: {}, treaties: [], wars: [[north, republic]] as never }
    };
    const trade = body([republic, north], [{ a: republic, b: north, type: "trade-agreement" }]);
    expect(scored(trade, north, war).reasons.some((reason) => reason.code === "war" && reason.side === republic)).toBe(
      true
    );
    const peace = body([republic, north], [{ members: [republic, north], type: "non-aggression" }]);
    expect(scored(peace, north, war).reasons.some((reason) => reason.code === "war")).toBe(false);
  });

  it("asks a margin, leans toward a patron, and lets tone tip a close call by at most 2", () => {
    const trade = body([north, south], [{ a: north, b: south, type: "trade-agreement" }]);
    const plain = scored(trade, north);
    expect(plain.reasons.some((reason) => reason.code === "margin" && reason.amount < 0)).toBe(true);
    expect(plain.reasons.some((reason) => reason.code === "patron" && reason.side === south)).toBe(true);
    const view = viewOf(spain, board(spain), north);
    expect(scoreTreaty(view, north, trade, { sway: 9 }).score).toBe(Math.round((plain.score + 2) * 100) / 100);
    expect(scoreTreaty(view, north, trade, { sway: -9 }).score).toBe(Math.round((plain.score - 2) * 100) / 100);
    expect(scoreTreaty(view, north, trade, { sway: 1 }).reasons.some((reason) => reason.code === "talk")).toBe(true);
  });

  it("estimates another side's score from its own motives", () => {
    const trade = body([north, south], [{ a: north, b: south, type: "trade-agreement" }]);
    const view = viewOf(spain, board(spain), north);
    expect(estimateTreaty(view, south, trade)).toEqual(scoreTreaty({ ...view, self: south }, south, trade));
  });

  it("decides: sign above the band, refuse below it, and draw within it", () => {
    expect(verdictOf(spain, 5)).toBe("sign");
    expect(verdictOf(spain, -5)).toBe("refuse");
    expect(verdictOf(spain, 0.5)).toBe("close");
    expect(decide(spain, 5, () => 0.99)).toBe("signed");
    expect(decide(spain, -5, () => 0)).toBe("refused");
    expect(decide(spain, 0.5, () => 0.1)).toBe("signed");
    expect(decide(spain, 0.5, () => 0.9)).toBe("refused");
    expect(decide(spain, 0, () => 0.4)).toBe("signed");
  });
});

/** The territories the listed sides hold whole. */
const ground = (state: ReturnType<typeof board>, sides: readonly string[]): readonly string[] =>
  [...europe.index.territories.keys()].filter((id) => {
    const control = state.control[territoryId(id)];
    return control?.kind === "controlled" && sides.includes(control.factionId);
  });

describe("the leader brake", () => {
  const trade = (a: FactionId, b: FactionId): DraftBody => body([a, b], [{ a, b, type: "trade-agreement" }], 6);
  // A trade's worth grows with the partner's income, so the brake is shown on a pact that does not.
  const pact = (a: FactionId, b: FactionId): DraftBody =>
    body([a, b], [{ members: [a, b], type: "non-aggression" }], 6);

  it("scores the same treaty lower with a runaway leader than with an even field", () => {
    const even = board(europe);
    const runaway = giveGround(
      europe,
      even,
      ground(even, ["united-kingdom", "prussia", "ottoman-empire", "spain", "portugal", "sweden", "denmark-norway"]),
      f("france")
    );
    for (const [self, other] of [
      [f("russia"), f("france")],
      [f("austria"), f("france")]
    ] as const) {
      const evenScore = scoreTreaty(viewOf(europe, even, self), self, pact(self, other));
      const aheadScore = scoreTreaty(viewOf(europe, runaway, self), self, pact(self, other));
      expect(aheadScore.score, `${self} with ${other}`).toBeLessThan(evenScore.score);
      expect(
        aheadScore.reasons.some((reason) => reason.code === "leader-cold" && reason.side === other),
        self
      ).toBe(true);
      expect(
        aheadScore.reasons.some((reason) => reason.code === "leader-gain"),
        self
      ).toBe(true);
    }
  });

  it("does not brake a treaty with someone else, nor on the leader itself", () => {
    const runaway = giveGround(
      europe,
      board(europe),
      ground(board(europe), [
        "united-kingdom",
        "prussia",
        "ottoman-empire",
        "spain",
        "portugal",
        "sweden",
        "denmark-norway"
      ]),
      f("france")
    );
    const view = viewOf(europe, runaway, f("austria"));
    expect(
      scoreTreaty(view, f("austria"), trade(f("austria"), f("russia"))).reasons.some((reason) =>
        reason.code.startsWith("leader")
      )
    ).toBe(false);
    const own = viewOf(europe, runaway, f("france"));
    expect(
      scoreTreaty(own, f("france"), trade(f("france"), f("russia"))).reasons.some((reason) =>
        reason.code.startsWith("leader")
      )
    ).toBe(false);
  });

  it("raises a joint attack on the leader's ground", () => {
    const even = board(europe);
    const runaway = giveGround(
      europe,
      even,
      ground(even, ["united-kingdom", "prussia", "ottoman-empire", "spain", "portugal", "sweden", "denmark-norway"]),
      f("france")
    );
    const attack = body(
      [f("austria"), f("russia")],
      [
        {
          attackers: [f("austria"), f("russia")],
          territoryId: territoryId("alsace-lorraine"),
          turn: 2,
          type: "joint-attack"
        }
      ],
      4
    );
    const view = viewOf(europe, runaway, f("austria"));
    expect(scoreTreaty(view, f("austria"), attack).reasons.some((reason) => reason.code === "leader-aimed")).toBe(true);
  });

  it("is data: no lead, no brake", () => {
    const view = viewOf(europe, board(europe), f("austria"));
    expect(
      scoreTreaty(view, f("austria"), trade(f("austria"), f("france"))).reasons.some((reason) =>
        reason.code.startsWith("leader")
      )
    ).toBe(false);
  });
});

describe("clauses by themselves", () => {
  it("prices ground by its income and by what the side wants of it", () => {
    const start = board(spain);
    const wanted = [...spain.index.territories.keys()].find(
      (id) =>
        start.control[id]?.kind === "controlled" && (start.control[id] as { factionId: FactionId }).factionId === north
    ) as string;
    const clause: Clause = { from: north, territoryId: territoryId(wanted), to: republic, type: "hand-ground" };
    const draft = body([republic, north], [clause]);
    expect(scored(draft, republic).score).toBeGreaterThan(0);
    expect(scored(draft, north).score).toBeLessThan(0);
  });
});
