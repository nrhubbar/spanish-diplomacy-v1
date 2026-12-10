import { describe, expect, it } from "vitest";
import { amendDraft, createDraft, markDraft } from "../../main/engine/diplomacy/drafts";
import { diplomacyOf, termsSize, withDiplomacy } from "../../main/engine/diplomacy/state";
import { diplomacyView } from "../../main/engine/diplomacy/view";
import { passageOpen } from "../../main/engine/diplomacy/passage";
import type { Clause, DiplomacyTurnOutcome, FactionId, GameState, Treaty, TreatyDraft } from "../../main/engine/types";
import { playerView } from "../../main/game/projection";
import { shippedRegistry, territory } from "../support/support";
import {
  pactOf,
  body,
  drafted,
  funds,
  marked,
  north,
  republic,
  signed,
  south,
  start,
  transfer,
  turn,
  withTreasury,
  world
} from "./fixture";

const scenario = world();
const board = start(scenario);
const codeOf = (result: { readonly ok: boolean; readonly refusal?: { readonly code: string } }): string =>
  result.ok ? "accepted" : (result.refusal?.code ?? "?");
const inForce = (state: GameState, treaty: Treaty): GameState =>
  withDiplomacy(state, { drafts: [], next: {}, treaties: [treaty] });

describe("a refusal tells a sender only what the sender can see", () => {
  const secretTrade: Treaty = {
    author: republic,
    clauses: [{ a: republic, b: north, secret: true, type: "trade-agreement" }],
    endTurn: 9,
    id: "republic-t1",
    parties: [republic, north],
    signedTurn: 1
  };
  const hidden = inForce(board, secretTrade);
  const draftTrade = body([south, republic], [{ a: south, b: republic, type: "trade-agreement" }]);

  it("does not count a secret trade agreement the sender is not party to, so the refusal is no oracle", () => {
    expect(codeOf(createDraft(scenario, hidden, south, draftTrade))).toBe("accepted");
    // The same refusal is given to a draft with no such treaty behind it.
    expect(codeOf(createDraft(scenario, board, south, draftTrade))).toBe("accepted");
    // A party to the treaty sees its own: the sender's own count is real.
    expect(
      codeOf(
        createDraft(
          scenario,
          hidden,
          republic,
          body([republic, south], [{ a: republic, b: south, type: "trade-agreement" }])
        )
      )
    ).toBe("too-many-trade-agreements");
  });

  it("checks the whole of it at reveal, where the draft fails alone", () => {
    const result = turn(
      scenario,
      marked(drafted(scenario, hidden, south, draftTrade).state, "south-1", { [south]: "signed", [republic]: "signed" })
    );
    expect(result.outcomes).toContainEqual(
      expect.objectContaining({
        kind: "treaty-failed",
        reason: { code: "no-longer-valid", refusal: { code: "too-many-trade-agreements", max: 1 } }
      })
    );
  });

  it("answers the same for a pact of someone else's as for no pact at all", () => {
    const pacts = withDiplomacy(board, { drafts: [], next: {}, pacts: [pactOf("p1", [north, south])], treaties: [] });
    const leave = (state: GameState, pactId: string) =>
      codeOf(
        createDraft(scenario, state, republic, body([republic, north], [{ pactId, party: north, type: "leave-pact" }]))
      );
    expect(leave(pacts, "p1")).toBe(leave(board, "p1"));
    expect(leave(pacts, "p1")).toBe("accepted");
  });
});

describe("the gift cap cannot be netted away", () => {
  const rich = withTreasury(board, republic, { funds: 100 });
  const long = world({ giftCap: { turnsOfIncome: 10 }, limits: { ...scenario.diplomacy!.limits, maxLifetime: 5 } });
  const code = (clauses: Clause[], lifetime = 5) =>
    codeOf(createDraft(long, rich, republic, body([republic, north], clauses, lifetime)));
  const subsidy: Clause = { amount: 90, from: republic, resourceId: funds, to: north, type: "subsidy" };

  it("counts a subsidy for every turn it pays, and lets a promise offset nothing", () => {
    // 90 a turn for 5 turns against 90 once: the old sum came to nothing; the true one is 360 against a cap of 217.
    expect(code([subsidy, transfer(north, republic, 90)])).toBe("gift-cap");
    expect(code([subsidy])).toBe("gift-cap");
    expect(code([{ ...subsidy, amount: 20 }])).toBe("accepted");
    // A subsidy coming in is no offset for a transfer going out.
    expect(
      code([transfer(republic, north, 90), { ...subsidy, from: north, to: republic }, transfer(republic, north, 90)])
    ).toBe("gift-cap");
  });

  it("still lets money moved at the same reveal offset money given", () => {
    expect(
      code([
        transfer(republic, north, 100),
        transfer(north, republic, 100),
        transfer(republic, north, 100),
        transfer(north, republic, 100)
      ])
    ).toBe("accepted");
  });
});

describe("ids carry nothing about drafts the viewer is not in", () => {
  it("number each author's drafts and treaties on its own", () => {
    const first = drafted(
      scenario,
      board,
      north,
      body([north, south], [{ members: [north, south], type: "non-aggression" }])
    );
    const second = drafted(
      scenario,
      first.state,
      republic,
      body([republic, south], [{ members: [republic, south], type: "non-aggression" }])
    );
    const third = drafted(
      scenario,
      second.state,
      republic,
      body([republic, north], [{ members: [republic, north], type: "non-aggression" }])
    );
    expect([first.id, second.id, third.id]).toEqual(["north-1", "republic-1", "republic-2"]);
    // The republic cannot tell, from its own ids, that the north has drafted at all.
    expect(diplomacyView(third.state.diplomacy, republic)?.drafts.map((entry) => entry.id)).toEqual([
      "republic-1",
      "republic-2"
    ]);
  });

  it("gives a treaty the number of its draft, and an outsider a plain number where the id would name a secret author", () => {
    const secret: Treaty = {
      author: north,
      clauses: [
        { members: [republic, south], type: "non-aggression" },
        { a: north, b: south, secret: true, type: "trade-agreement" }
      ],
      endTurn: 9,
      id: "north-t3",
      parties: [north, republic, south],
      signedTurn: 1
    };
    const seen = diplomacyView(inForce(board, secret).diplomacy, south)?.treaties;
    expect(seen?.[0]?.id).toBe("north-t3");
    const stranger = diplomacyView(
      inForce(board, { ...secret, parties: [north, republic, south] }).diplomacy,
      "cy" as FactionId
    )?.treaties[0];
    expect(stranger?.id).toBe("seen-0");
    expect(stranger?.parties).toEqual([republic, south]);
    expect(JSON.stringify(stranger)).not.toContain("north");
  });
});

describe("a mark is for the terms the player read", () => {
  const { id, state } = drafted(scenario, board, republic, body([republic, north], [transfer(republic, north, 5)]));
  const amended = amendDraft(
    scenario,
    state,
    north,
    id,
    body([republic, north], [transfer(republic, north, 4)]),
    new Set(),
    1
  );

  it("refuses a mark of a revision that was amended after it was read", () => {
    if (!amended.ok) throw new Error("amend");
    expect(diplomacyOf(amended.state).drafts[0]?.revision).toBe(2);
    expect(codeOf(markDraft(amended.state, republic, id, "signed", 1))).toBe("draft-changed");
    expect(codeOf(markDraft(amended.state, republic, id, "signed", 2))).toBe("accepted");
  });

  it("refuses an amendment made on a stale read, and keeps the revision when nothing changed", () => {
    if (!amended.ok) throw new Error("amend");
    expect(
      codeOf(
        amendDraft(
          scenario,
          amended.state,
          republic,
          id,
          body([republic, north], [transfer(republic, north, 3)]),
          new Set(),
          1
        )
      )
    ).toBe("draft-changed");
    const same = amendDraft(
      scenario,
      amended.state,
      republic,
      id,
      body([republic, north], [transfer(republic, north, 4)]),
      new Set(),
      2
    );
    expect(same.ok && diplomacyOf(same.state).drafts[0]?.revision).toBe(2);
  });
});

describe("limits across drafts", () => {
  it("lets a side be named in only so many open drafts, whoever the authors are", () => {
    const tight = world({ limits: { ...scenario.diplomacy!.limits, maxDraftsNamingSide: 2 } });
    const note = (author: FactionId, other: FactionId) =>
      body([author, other], [{ members: [author, other], type: "non-aggression" }]);
    let state = start(tight);
    state = drafted(tight, state, republic, note(republic, north)).state;
    state = drafted(tight, state, south, note(south, north)).state;
    expect(codeOf(createDraft(tight, state, republic, note(republic, north)))).toBe("too-many-drafts-naming");
    expect(codeOf(createDraft(tight, state, republic, note(republic, south)))).toBe("accepted");
  });

  it("keeps each author's drafts within a byte budget, for a new draft and for an amendment", () => {
    const small = world({ limits: { ...scenario.diplomacy!.limits, maxDraftBytes: 150 } });
    const one = body([republic, north], [{ members: [republic, north], type: "non-aggression" }]);
    const { id, state } = drafted(small, start(small), republic, one);
    expect(codeOf(createDraft(small, state, republic, one))).toBe("draft-too-large");
    expect(
      codeOf(
        amendDraft(
          small,
          state,
          republic,
          id,
          body(
            [republic, north],
            [transfer(republic, north, 1), transfer(republic, north, 2), transfer(republic, north, 3)]
          ),
          new Set(),
          1
        )
      )
    ).toBe("draft-too-large");
  });

  it("names no side that is out of the game, and no ground twice", () => {
    const ground = scenario.index.subTerritoriesByTerritory.get(territory("la-rioja"))![0]!.id;
    const hand: Clause = {
      from: north,
      subTerritoryId: ground,
      territoryId: territory("la-rioja"),
      to: republic,
      type: "hand-ground"
    };
    expect(codeOf(createDraft(scenario, board, republic, body([republic, north], [hand, hand])))).toBe(
      "ground-named-twice"
    );
    const gone: GameState = {
      ...board,
      units: Object.fromEntries(Object.entries(board.units).filter(([, unit]) => unit.factionId !== south)),
      control: Object.fromEntries(
        Object.entries(board.control)
          .filter(([, control]) => !(control.kind === "controlled" && control.factionId === south))
          .map(([key, control]) => [
            key,
            control.kind === "contested"
              ? { ...control, factionIds: control.factionIds.filter((id) => id !== south) }
              : control
          ])
      ),
      subTerritories: Object.fromEntries(
        Object.entries(board.subTerritories).map(([key, site]) => [
          key,
          site.holder === south ? { ...site, holder: north } : site
        ])
      )
    };
    expect(
      codeOf(
        createDraft(
          scenario,
          gone,
          republic,
          body([republic, south], [{ members: [republic, south], type: "non-aggression" }])
        )
      )
    ).toBe("side-eliminated");
  });
});

describe("outsiders learn only the sides a public clause names", () => {
  const mixed: Clause[] = [
    { members: [republic, north], type: "non-aggression" },
    { a: republic, b: south, secret: true, type: "trade-agreement" }
  ];
  const state = signed(scenario, board, republic, body([republic, north, south], mixed));

  it("keeps a side named only in secret clauses out of the announcement, the treaty and the draft", () => {
    const result = turn(scenario, state);
    const announced = result.outcomes.find(
      (outcome): outcome is Extract<DiplomacyTurnOutcome, { kind: "treaty-announced" }> =>
        outcome.kind === "treaty-announced"
    );
    expect(announced?.parties).toEqual([republic, north]);
    const open = drafted(scenario, board, republic, body([republic, north, south], mixed, 2, { public: true })).state;
    const seen = diplomacyView(open.diplomacy, "cy" as FactionId)?.drafts[0];
    expect(seen?.parties).toEqual([republic, north]);
    expect(JSON.stringify(seen)).not.toContain("south");
  });
});

describe("a secret hand-over of ground", () => {
  const part = scenario.index.subTerritoriesByTerritory.get(territory("la-rioja"))![0]!.id;
  const hand = (secret: boolean): Clause => ({
    from: north,
    ...(secret ? { secret: true as const } : {}),
    subTerritoryId: part,
    territoryId: territory("la-rioja"),
    to: republic,
    type: "hand-ground"
  });

  it("names its cause only to the sides that can read the clause; everyone else sees ordinary ground change hands", () => {
    const result = turn(scenario, signed(scenario, board, north, body([north, republic], [hand(true)])));
    const change = result.subTerritoryChanges.find((entry) => entry.subTerritoryId === part);
    expect(change).toMatchObject({ cause: "treaty", secretTo: [north, republic] });
    const asSouth = playerSeen(result, south);
    expect(asSouth).toMatchObject({ cause: "sweep" });
    expect(JSON.stringify(asSouth)).not.toContain("secretTo");
    expect(playerSeen(result, republic)).toMatchObject({ cause: "treaty" });
    const open = turn(scenario, signed(scenario, board, north, body([north, republic], [hand(false)])));
    expect(playerSeen(open, south)).toMatchObject({ cause: "treaty" });
  });

  function playerSeen(result: ReturnType<typeof turn>, viewer: FactionId) {
    const record = {
      report: { ...result, turnNumber: 1 },
      state: result.finalState,
      seats: {
        [republic]: { kind: "human", playerId: "r" },
        [north]: { kind: "human", playerId: "n" },
        [south]: { kind: "human", playerId: "s" }
      },
      clocks: {},
      orders: {},
      turns: [],
      status: "planning",
      version: 1,
      gameId: "g",
      scenarioId: scenario.id,
      timerMinutes: 0,
      scenarioVersion: "v",
      rulesVersion: 1,
      schemaVersion: 2,
      planningEntropy: ""
    } as never;
    const who = viewer === republic ? "r" : viewer === north ? "n" : "s";
    return playerView(scenario, record, who as never).report?.subTerritoryChanges.find(
      (entry) => entry.subTerritoryId === part
    );
  }
});

describe("a treaty with a side's own treaty cap, per side", () => {
  it("fails only the draft that names a side already at its cap", () => {
    let state = board;
    for (const other of [north, south])
      state = signed(
        scenario,
        state,
        republic,
        body([republic, other], [{ members: [republic, other], type: "non-aggression" }])
      );
    const first = turn(scenario, state);
    expect(diplomacyOf(first.finalState).treaties).toHaveLength(2);
    // Next turn republic is at its cap of 2: a draft naming republic fails alone, one between the others stands.
    const again = signed(
      scenario,
      signed(
        scenario,
        { ...first.finalState, turnNumber: 2 },
        republic,
        body(
          [republic, north],
          [{ attackers: [republic, north], territoryId: territory("madrid"), turn: 3, type: "joint-attack" }]
        )
      ),
      south,
      body([south, north], [{ members: [south, north], type: "non-aggression" }])
    );
    const second = turn(scenario, again);
    expect(second.outcomes.filter((outcome) => outcome.kind === "treaty-failed")).toMatchObject([
      { reason: { code: "too-many-treaties" } }
    ]);
  });
});

describe("speed", () => {
  it("answers passage from a memo, and the same board gives the same answer twice", () => {
    const passage: Treaty = {
      author: north,
      clauses: [{ from: north, territoryIds: [territory("castilla-y-leon")], to: republic, type: "passage" }],
      endTurn: 5,
      id: "north-t1",
      parties: [north, republic],
      signedTurn: 1
    };
    const state: GameState = { ...inForce(board, passage), turnNumber: 2 };
    expect(passageOpen(scenario, state, republic, territory("castilla-y-leon"))).toBe(true);
    expect(passageOpen(scenario, state, republic, territory("castilla-y-leon"))).toBe(true);
    expect(passageOpen(scenario, state, south, territory("castilla-y-leon"))).toBe(false);
    expect(passageOpen(scenario, board, republic, territory("castilla-y-leon"))).toBe(false);
  });
});

describe("a busy game's diplomacy state", () => {
  const limits = {
    maxDraftBytes: 2000,
    maxOpenDrafts: 3,
    maxParties: 8,
    maxTreatiesPerSide: 6,
    maxTreatyBytes: 6000
  } as const;
  const real = shippedRegistry().require("third-coalition-1805" as never).scenario;
  const sides = real.factions.map((faction) => faction.id);
  const places = real.territories.map((place) => place.id);

  /** Clauses of every fat kind, added while the terms stay within `share` bytes. */
  function fill(
    author: FactionId,
    index: number,
    share: number,
    parties: readonly FactionId[]
  ): Pick<TreatyDraft, "clauses" | "lifetime" | "parties"> {
    const make = (step: number): Clause => {
      const other = parties[(step + 1) % parties.length] as FactionId;
      const at = (offset: number) => places[(index + step + offset) % places.length] as never;
      switch (step % 5) {
        case 0:
          return { amount: 12, from: author, resourceId: funds, secret: true, to: other, type: "transfer" };
        case 1:
          return {
            action: { kind: "attack", territoryId: at(0) },
            actor: other,
            amount: 5,
            payer: author,
            resourceId: funds,
            turn: 12,
            type: "act-for-me"
          };
        case 2:
          return { from: author, territoryIds: [0, 1, 2, 3, 4, 5].map(at), to: other, type: "passage" };
        case 3:
          return { attackers: parties, territoryId: at(2), turn: 14, type: "joint-attack" };
        default:
          return { members: parties, type: "non-aggression" };
      }
    };
    const clauses: Clause[] = [];
    while (clauses.length < 8 && termsSize({ clauses: [...clauses, make(clauses.length)], parties }) <= share)
      clauses.push(make(clauses.length));
    return { clauses, lifetime: 10, parties };
  }

  const group = (index: number): readonly FactionId[] =>
    Array.from({ length: limits.maxParties }, (_, step) => sides[(index + step) % sides.length] as FactionId);
  const drafts: TreatyDraft[] = sides.flatMap((author, index) =>
    Array.from({ length: limits.maxOpenDrafts }, (_, n): TreatyDraft => {
      const terms = fill(author, index + n, Math.floor(limits.maxDraftBytes / limits.maxOpenDrafts), group(index + n));
      return {
        ...terms,
        author,
        id: `${author}-${String(n + 1)}`,
        marks: Object.fromEntries(terms.parties.map((id) => [id, "signed" as const])),
        revision: 3
      };
    })
  );
  /** The most treaties the byte budget allows: every side in 6 of them, each of two sides, a share of its 6,000 bytes. */
  const treaties: Treaty[] = sides.flatMap((author, index) =>
    [1, 2, 3].map((gap): Treaty => ({
      ...fill(author, index + gap, limits.maxTreatyBytes / limits.maxTreatiesPerSide, [
        author,
        sides[(index + gap) % sides.length] as FactionId
      ]),
      author,
      endTurn: 40,
      held: [1],
      id: `${author}-t${String(gap)}`,
      signedTurn: 30
    }))
  );
  const bytes = (value: unknown): number => new TextEncoder().encode(JSON.stringify(value)).length;

  it("fits the store's item limit with room to spare: 22 sides, every draft and treaty at its largest, and the results", () => {
    expect(sides).toHaveLength(22);
    // Every side is party to 6 treaties, within both limits.
    for (const id of sides)
      expect(treaties.filter((treaty) => treaty.parties.includes(id))).toHaveLength(limits.maxTreatiesPerSide);
    for (const id of sides)
      expect(
        treaties.filter((treaty) => treaty.parties.includes(id)).reduce((sum, treaty) => sum + termsSize(treaty), 0)
      ).toBeLessThanOrEqual(limits.maxTreatyBytes);
    for (const id of sides)
      expect(
        drafts.filter((entry) => entry.author === id).reduce((sum, entry) => sum + termsSize(entry), 0)
      ).toBeLessThanOrEqual(limits.maxDraftBytes);
    const state = { drafts, next: Object.fromEntries(sides.map((id) => [id, 4])), treaties } satisfies NonNullable<
      GameState["diplomacy"]
    >;
    // A turn in which every draft is signed (the most results a turn can carry), and as many fail.
    const outcomes: DiplomacyTurnOutcome[] = [
      ...drafts.flatMap((entry): DiplomacyTurnOutcome[] => [
        {
          clauses: entry.clauses,
          endTurn: 40,
          kind: "treaty-signed",
          parties: entry.parties,
          treatyId: `${entry.author}-t9`
        },
        {
          clauses: entry.clauses.filter((clause) => clause.secret !== true),
          endTurn: 40,
          kind: "treaty-announced",
          parties: entry.parties,
          treatyId: `${entry.author}-t9`
        },
        ...entry.clauses.flatMap((clause): DiplomacyTurnOutcome[] =>
          clause.type === "transfer"
            ? [
                {
                  amount: clause.amount,
                  cause: "transfer",
                  from: clause.from,
                  kind: "treaty-payment",
                  resourceId: clause.resourceId,
                  to: clause.to,
                  treatyId: `${entry.author}-t9`
                }
              ]
            : []
        )
      ])
    ];
    expect(bytes(state)).toBeLessThan(200_000);
    expect(bytes(outcomes)).toBeLessThan(200_000);
    expect(bytes(state) + bytes(outcomes)).toBeLessThan(330_000);
  });

  it("refuses a signature that would take a side past its treaty load, with the side named", () => {
    const tight = world({ limits: { ...scenario.diplomacy!.limits, maxTreatyBytes: 150 } });
    const note = body([republic, north], [{ members: [republic, north], type: "non-aggression" }]);
    const result = turn(tight, signed(tight, signed(tight, start(tight), republic, note), north, note));
    expect(result.outcomes.filter((outcome) => outcome.kind === "treaty-failed")).toMatchObject([
      { reason: { code: "too-many-treaties", factionId: republic } }
    ]);
  });
});
