import { describe, expect, it } from "vitest";
import { judge, wouldBreach } from "../../main/engine/diplomacy/breach";
import { diplomacyOf } from "../../main/engine/diplomacy/state";
import type {
  Breach,
  Clause,
  FactionId,
  GameState,
  MoveOrder,
  Order,
  SubTerritoryId,
  TurnResolutionResult
} from "../../main/engine/types";
import { territory } from "../support/support";
import { opaque } from "../../main/engine/diplomacy/state";
import {
  attacksOn,
  movesInto,
  body,
  brokenIn,
  drafted,
  funds,
  inForce,
  ledgerOf,
  marked,
  north,
  pactOf,
  republic,
  south,
  start,
  submit,
  treatyOf,
  trustNow,
  turn,
  withDiplomacy,
  withTreasury,
  world
} from "./fixture";

const scenario = world();
const board = start(scenario);
/** The south's army stands next to Madrid, so the north and the south can both attack it. */
const staged = (): GameState => ({
  ...board,
  units: {
    ...board.units,
    ["south-granada-6" as never]: {
      ...board.units["south-granada-6" as never],
      territoryId: territory("castilla-la-mancha")
    }
  }
});
const pact = (extra = {}) => pactOf("p1", [republic, north], extra);

describe("non-aggression and coalition: an attack on a member", () => {
  const state = inForce(scenario, { pacts: [pact()] });
  const [attack] = attacksOn(scenario, state, republic, north);

  it("finds an attack to use", () => {
    expect(attack).toBeDefined();
  });

  it("is broken by an advance into a member's ground, and named: who, what, against whom, which turn", () => {
    const result = turn(scenario, state, [submit(republic, [attack as Order])]);
    expect(brokenIn(result)).toEqual([
      {
        against: [north],
        breaker: republic,
        kind: "attacked",
        ref: "p1",
        territoryId: (attack as MoveOrder).to,
        turn: 1
      }
    ]);
  });

  it("is kept when nobody attacks: the pact earns trust each turn, named in the ledger, up to the cap", () => {
    const result = turn(scenario, state);
    expect(brokenIn(result)).toEqual([]);
    expect(trustNow(result.finalState, republic, north)).toBe(52);
    expect(ledgerOf(result.finalState)?.entries).toEqual([{ change: 2, kind: "kept", ref: "p1", turn: 1 }]);
  });

  it("does not count an order the reveal refused: no attack was made", () => {
    const refused = { ...(attack as Order), unitId: "no-such-unit" } as Order;
    expect(brokenIn(turn(scenario, state, [submit(republic, [refused])]))).toEqual([]);
    const notOurs = { ...(attack as Order), factionId: north } as Order;
    expect(brokenIn(turn(scenario, state, [submit(republic, [notOurs])]))).toEqual([]);
  });

  it("counts an attack that bounced: the army went", () => {
    // Both sides' armies march at one ground that neither holds: the moves meet and bounce.
    const bounced = findBounce();
    const { result } = bounced;
    expect(result.outcomes.filter((outcome) => outcome.kind === "bounced-move")).toHaveLength(2);
    expect(brokenIn(result).map((breach) => [breach.breaker, breach.kind])).toEqual([
      [republic, "attacked"],
      [north, "attacked"]
    ]);
  });

  it("a coalition is bound the same way, and a pact between two others binds neither of us", () => {
    const coalition = inForce(scenario, { pacts: [pact({ type: "coalition" })] });
    expect(brokenIn(turn(scenario, coalition, [submit(republic, [attack as Order])]))).toHaveLength(1);
    const elsewhere = inForce(scenario, { pacts: [pactOf("p2", [north, south])] });
    expect(brokenIn(turn(scenario, elsewhere, [submit(republic, [attack as Order])]))).toEqual([]);
  });

  it("does not bind before the turn after it was signed, nor after its end turn", () => {
    expect(
      brokenIn(
        turn(scenario, inForce(scenario, { pacts: [pact({ signedTurn: 1 })] }), [submit(republic, [attack as Order])])
      )
    ).toEqual([]);
    expect(
      brokenIn(
        turn(scenario, inForce(scenario, { pacts: [pact({ endTurn: 0 })] }), [submit(republic, [attack as Order])])
      )
    ).toEqual([]);
  });

  it("closes a pact on its end turn", () => {
    const result = turn(scenario, inForce(scenario, { pacts: [pact({ endTurn: 1 })] }));
    expect(diplomacyOf(result.finalState).pacts).toBeUndefined();
    expect(result.outcomes.find((outcome) => outcome.kind === "pact-ended")).toMatchObject({
      cause: "expired",
      pactId: "p1"
    });
  });
});

/** Two armies marching at each other along one road meet head-on and both bounce. */
function findBounce(): { readonly order: Order; readonly result: TurnResolutionResult } {
  const state = inForce(scenario, { pacts: [pact()] });
  const order = (factionId: FactionId, unitId: string, from: string, to: string): Order => ({
    factionId,
    from: territory(from),
    kind: "move",
    to: territory(to),
    unitId: unitId as never
  });
  const mine = order(republic, "rep-wad-ras-1", "madrid", "castilla-y-leon");
  const theirs = order(north, "north-san-marcial-22", "castilla-y-leon", "madrid");
  return { order: mine, result: turn(scenario, state, [submit(republic, [mine]), submit(north, [theirs])]) };
}

describe("joint attack: an aggression pact", () => {
  // The south's army stands next to Madrid, so the north and the south can both attack it.
  const goal = territory("madrid");
  const [byNorth] = movesInto(scenario, staged(), north, goal);
  const [bySouth] = movesInto(scenario, staged(), south, goal);
  const aggression = (turnNumber = 1) =>
    pactOf("p1", [north, south], { target: { territoryId: goal, turn: turnNumber }, type: "aggression" });
  const inPlay = (turnNumber = 1): GameState => inForce(scenario, { pacts: [aggression(turnNumber)] }, staged());

  it("is kept when every member attacks the named ground on the named turn: carried out, trust rises", () => {
    expect(byNorth).toBeDefined();
    expect(bySouth).toBeDefined();
    const result = turn(scenario, inPlay(), [submit(south, [bySouth as Order]), submit(north, [byNorth as Order])]);
    expect(brokenIn(result)).toEqual([]);
    expect(ledgerOf(result.finalState)?.entries.filter((entry) => entry.kind === "carried-out")).toHaveLength(2);
    expect(trustNow(result.finalState, north, south)).toBe(62);
  });

  it("is broken by the member that did not: named, against the other, and refused orders do not count", () => {
    const result = turn(scenario, inPlay(), [submit(south, [bySouth as Order])]);
    expect(brokenIn(result)).toEqual([
      { against: [south], breaker: north, kind: "joint-attack-missed", ref: "p1", territoryId: goal, turn: 1 }
    ]);
    expect(trustNow(result.finalState, south, north)).toBe(10);
    const refused = { ...(bySouth as Order), unitId: "ghost" } as Order;
    expect(
      brokenIn(turn(scenario, inPlay(), [submit(south, [refused]), submit(north, [byNorth as Order])])).map(
        (breach) => breach.breaker
      )
    ).toEqual([south]);
  });

  it("asks nothing on any other turn", () => {
    expect(brokenIn(turn(scenario, inPlay(2)))).toEqual([]);
  });
});

describe("Military Access: the grantee standing in the ground", () => {
  const passage: Clause = { from: north, territoryIds: [territory("castilla-y-leon")], to: republic, type: "passage" };
  const state = inForce(scenario, { treaties: [treatyOf("t1", [north, republic], [passage])] });
  const into = movesInto(scenario, state, republic, territory("castilla-y-leon"));

  it("breaks nothing by a move that ends in the ground: the grantee stands there as a guest, without a battle", () => {
    const [order] = into;
    expect(order).toBeDefined();
    const result = turn(scenario, state, [submit(republic, [order as Order])]);
    expect(brokenIn(result)).toEqual([]);
    expect(
      result.outcomes.some(
        (outcome) =>
          outcome.kind === "battle" &&
          outcome.site.kind !== "meeting" &&
          outcome.site.territoryId === territory("castilla-y-leon")
      )
    ).toBe(false);
    expect(result.finalState.units[(order as MoveOrder).unitId]?.territoryId).toBe(territory("castilla-y-leon"));
  });

  it("is taken back by the grantor, at once and with a breach, or ended with a turn's notice at a small cost", () => {
    const revoked = turn(
      scenario,
      withDiplomacy(state, { ...diplomacyOf(state), intents: [{ by: north, how: "now", id: "t1" }] })
    );
    expect(brokenIn(revoked)).toMatchObject([
      { breaker: north, against: [republic], kind: "passage-revoked", ref: opaque(undefined, "t1") }
    ]);
    expect(diplomacyOf(revoked.finalState).treaties).toEqual([]);
    expect(trustNow(revoked.finalState, republic, north)).toBe(10);
    const given = turn(
      scenario,
      withDiplomacy(state, { ...diplomacyOf(state), intents: [{ by: north, how: "notice", id: "t1" }] })
    );
    expect(brokenIn(given)).toEqual([]);
    expect(diplomacyOf(given.finalState).treaties[0]?.notice).toEqual({ by: north, turn: 1 });
    expect(trustNow(given.finalState, republic, north)).toBe(45);
    const ended = turn(scenario, { ...given.finalState, turnNumber: 2 });
    expect(diplomacyOf(ended.finalState).treaties).toEqual([]);
    expect(ended.outcomes.some((outcome) => outcome.kind === "treaty-ended")).toBe(true);
  });
});

describe("defensive pacts", () => {
  const defensive = pactOf("p1", [republic, south], { type: "defensive" });
  const state = inForce(scenario, { pacts: [defensive] });
  const [onRepublic] = attacksOn(scenario, state, north, republic);

  it("owes an attack on whoever attacks a member, answered in time or broken", () => {
    expect(onRepublic).toBeDefined();
    const first = turn(scenario, state, [submit(north, [onRepublic as Order])]);
    expect(brokenIn(first)).toEqual([]);
    expect(diplomacyOf(first.finalState).pacts?.[0]?.owed).toEqual([{ by: south, due: 3, for: republic, vs: north }]);
    const second = turn(scenario, { ...first.finalState, turnNumber: 2 });
    expect(brokenIn(second)).toEqual([]);
    const third = turn(scenario, { ...second.finalState, turnNumber: 3 });
    expect(brokenIn(third)).toEqual([
      { against: [republic], breaker: south, kind: "defence-missed", ref: "p1", turn: 3 }
    ]);
    expect(diplomacyOf(third.finalState).pacts?.[0]?.owed).toBeUndefined();
  });

  it("is answered by an attack on the aggressor's ground", () => {
    const owed = { ...defensive, owed: [{ by: south, due: 2, for: republic, vs: north }] };
    const goal = attacksOn(scenario, state, republic, north)[0] as MoveOrder;
    const answer: MoveOrder = { ...goal, factionId: south };
    const verdict = judge(scenario, inForce(scenario, { pacts: [owed] }), { advances: [answer], raids: [] });
    expect(verdict.breaches).toEqual([]);
    expect(verdict.carriedOut).toEqual([{ from: south, ref: "p1", to: republic }]);
    expect(verdict.owed.get("p1")).toEqual([]);
  });
});

describe("leaving a pact, and promising to", () => {
  const trio = pactOf("p1", [republic, north, south]);
  const state = inForce(scenario, { pacts: [trio] });
  const queue = (how: "notice" | "now"): GameState =>
    withDiplomacy(state, { ...diplomacyOf(state), intents: [{ by: south, how, id: "p1" }] });

  it("with notice: the member leaves a turn after, for a small loss of trust with each member", () => {
    const given = turn(scenario, queue("notice"));
    expect(brokenIn(given)).toEqual([]);
    expect(diplomacyOf(given.finalState).pacts?.[0]).toMatchObject({
      members: [republic, north, south],
      notices: [{ by: south, turn: 1 }]
    });
    expect(trustNow(given.finalState, republic, south)).toBe(47);
    expect(trustNow(given.finalState, north, south)).toBe(47);
    const left = turn(scenario, { ...given.finalState, turnNumber: 2 });
    expect(diplomacyOf(left.finalState).pacts?.[0]?.members).toEqual([republic, north]);
    expect(left.outcomes.find((outcome) => outcome.kind === "pact-left")).toMatchObject({
      cause: "notice",
      member: south
    });
  });

  it("without notice: at once, and a breach against every member", () => {
    const result = turn(scenario, queue("now"));
    expect(brokenIn(result)).toEqual([
      { against: [republic, north], breaker: south, kind: "left-without-notice", ref: "p1", turn: 1 }
    ]);
    expect(diplomacyOf(result.finalState).pacts?.[0]?.members).toEqual([republic, north]);
    expect(trustNow(result.finalState, republic, south)).toBe(10);
  });

  it("dissolves a pact left with fewer than two", () => {
    const pair = withDiplomacy(inForce(scenario, { pacts: [pact()] }), {
      ...diplomacyOf(inForce(scenario, { pacts: [pact()] })),
      intents: [{ by: north, how: "now", id: "p1" }]
    });
    const result = turn(scenario, pair);
    expect(diplomacyOf(result.finalState).pacts).toBeUndefined();
    expect(result.outcomes.find((outcome) => outcome.kind === "pact-ended")).toMatchObject({ cause: "dissolved" });
  });

  it("a promise to leave is broken by staying in until the treaty ends, and carried out by leaving", () => {
    const promise = treatyOf("t1", [republic, south], [{ pactId: "p1", party: south, type: "leave-pact" }], {
      endTurn: 1
    });
    const staying = turn(scenario, inForce(scenario, { pacts: [trio], treaties: [promise] }));
    expect(brokenIn(staying)).toEqual([
      { against: [republic], breaker: south, kind: "stayed-in-pact", ref: opaque(undefined, "t1"), turn: 1 }
    ]);
    const gone = inForce(scenario, { pacts: [pactOf("p1", [republic, north])], treaties: [promise] });
    const leftIt = turn(scenario, gone);
    expect(brokenIn(leftIt)).toEqual([]);
    expect(leftIt.outcomes.filter((outcome) => outcome.kind === "promise-broken")).toEqual([]);
    expect(
      ledgerOf(leftIt.finalState)?.entries.some((entry) => entry.kind === "carried-out" && entry.from === south)
    ).toBe(true);
  });
});

describe("money promises", () => {
  it("a subsidy the payer cannot make is a breach; a paid one is kept", () => {
    const subsidy: Clause = { amount: 100, from: north, resourceId: funds, to: republic, type: "subsidy" };
    const state = inForce(scenario, { treaties: [treatyOf("t1", [north, republic], [subsidy])] });
    const broke = turn(scenario, withTreasury(state, north, { funds: 0 }));
    expect(brokenIn(broke)).toMatchObject([
      { breaker: north, against: [republic], kind: "payment-missed", ref: opaque(undefined, "t1") }
    ]);
    const paid = turn(scenario, withTreasury(state, north, { funds: 1000 }));
    expect(brokenIn(paid)).toEqual([]);
    expect(
      ledgerOf(paid.finalState)?.entries.some(
        (entry) => entry.kind === "kept" && entry.from === north && entry.to === republic
      )
    ).toBe(true);
  });

  it("a paid-on-delivery request not delivered is a breach by the actor; delivered, a promise carried out", () => {
    const [order] = attacksOn(scenario, board, north, republic);
    expect(order).toBeDefined();
    const act: Clause = {
      action: { kind: "attack", territoryId: (order as MoveOrder).to },
      actor: north,
      amount: 4,
      payer: republic,
      resourceId: funds,
      turn: 1,
      type: "act-for-me"
    };
    const state = inForce(scenario, { treaties: [treatyOf("t1", [republic, north], [act], { held: [0] })] });
    expect(brokenIn(turn(scenario, state))).toMatchObject([
      { breaker: north, against: [republic], kind: "action-undelivered" }
    ]);
    const done = turn(scenario, state, [submit(north, [order as Order])]);
    expect(brokenIn(done)).toEqual([]);
    expect(
      ledgerOf(done.finalState)?.entries.some(
        (entry) => entry.kind === "carried-out" && entry.from === north && entry.to === republic
      )
    ).toBe(true);
  });
});

describe("what a breach costs, and who minds", () => {
  const attackState = (pacts = [pact()]): GameState => inForce(scenario, { pacts });
  const [attack] = attacksOn(scenario, attackState(), republic, north);

  it("the victim trusts the breaker 40 less; each other side moves by its stance toward the victim", () => {
    const friend = pactOf("p2", [south, north]);
    const result = turn(scenario, attackState([pact(), friend]), [submit(republic, [attack as Order])]);
    expect(trustNow(result.finalState, north, republic)).toBe(10);
    // The south is the north's ally (stance +1): it loses 15 in the breaker.
    expect(trustNow(result.finalState, south, republic)).toBe(35);
    const rivals = world({ trust: { ...world().diplomacy!.trust, rivals: [[south, north]] } });
    const against = turn(rivals, attackState([pact()]), [submit(republic, [attack as Order])]);
    expect(trustNow(against.finalState, south, republic)).toBe(65);
  });

  it("a secret promise broken costs only the victim, and nobody else reads which clause", () => {
    const result = turn(scenario, attackState([pact({ secret: true }), pactOf("p2", [south, north])]), [
      submit(republic, [attack as Order])
    ]);
    expect(trustNow(result.finalState, north, republic)).toBe(10);
    expect(trustNow(result.finalState, south, republic)).toBe(50);
    expect(ledgerOf(result.finalState)?.entries.every((entry) => entry.secret === true || entry.kind !== "broke")).toBe(
      true
    );
  });

  it("trust moves a point toward the base each turn", () => {
    const rules = world({ trust: { ...world().diplomacy!.trust, start: [{ from: republic, to: north, value: 35 }] } });
    const result = turn(rules, start(rules));
    expect(trustNow(result.finalState, republic, north)).toBe(36);
  });
});

describe("wouldBreach: the warning before the order, and the report after it agree", () => {
  const trio = pactOf("p1", [republic, north, south]);
  const goal = territory("castilla-y-leon");
  const positions: readonly (readonly [string, GameState])[] = [
    ["a pact", inForce(scenario, { pacts: [pact()] })],
    ["a trio coalition", inForce(scenario, { pacts: [{ ...trio, type: "coalition" }] })],
    [
      "an aggression pact",
      inForce(
        scenario,
        {
          pacts: [
            pactOf("p1", [north, south], { target: { territoryId: territory("madrid"), turn: 1 }, type: "aggression" })
          ]
        },
        staged()
      )
    ],
    [
      "a passage treaty",
      inForce(scenario, {
        treaties: [
          treatyOf("t1", [north, republic], [{ from: north, territoryIds: [goal], to: republic, type: "passage" }])
        ]
      })
    ],
    [
      "a defensive pact",
      inForce(scenario, {
        pacts: [
          pactOf("p1", [republic, north], {
            owed: [{ by: republic, due: 1, for: north, vs: south }],
            type: "defensive"
          })
        ]
      })
    ],
    [
      "a queued departure",
      withDiplomacy(inForce(scenario, { pacts: [trio] }), {
        ...diplomacyOf(inForce(scenario, { pacts: [trio] })),
        intents: [{ by: south, how: "now", id: "p1" }]
      })
    ]
  ];

  function ordersFor(state: GameState, factionId: FactionId): readonly (readonly Order[])[] {
    const mine = Object.values(state.units).filter((unit) => unit.factionId === factionId);
    const moves = mine.flatMap((unit) =>
      scenario.territories.map((place): Order => ({
        factionId,
        from: unit.territoryId,
        kind: "move",
        to: place.id,
        unitId: unit.id
      }))
    );
    const other: Order[] = [
      ...mine.slice(0, 2).flatMap((unit): Order[] => [
        { factionId, kind: "disband", unitId: unit.id },
        { factionId, kind: "replenish", unitId: unit.id },
        { factionId, kind: "sack", unitId: unit.id }
      ]),
      { factionId, kind: "recruit", territoryId: goal, unitTypeId: "x" as never }
    ];
    const some = moves.filter((order) => order.kind === "move" && order.from !== order.to).slice(0, 220);
    return [[], ...some.map((order) => [order]), ...other.map((order) => [order]), some.slice(0, 3)];
  }

  it.each(positions)("%s: for every order kind the warning is exactly what the income step reports", (_name, state) => {
    for (const factionId of [republic, north, south]) {
      for (const orders of ordersFor(state, factionId)) {
        const warned = wouldBreach(state, scenario, factionId, orders);
        const reported = brokenIn(turn(scenario, state, [submit(factionId, orders)])).filter(
          (breach) =>
            breach.breaker === factionId &&
            !["payment-missed", "action-undelivered", "stayed-in-pact"].includes(breach.kind)
        );
        expect(reported).toEqual(warned);
      }
    }
  });

  it("warns of a queued departure before it is sent, and of nothing in a scenario without diplomacy", () => {
    const plain = { ...scenario, diplomacy: undefined } as unknown as typeof scenario;
    expect(wouldBreach(board, plain, republic, [])).toEqual([]);
    const pending: readonly Breach[] = wouldBreach(positions[5]![1], scenario, south, []);
    expect(pending).toMatchObject([{ breaker: south, kind: "left-without-notice" }]);
  });

  it("judges a planned raid on ground the scenario lacks as no breach, since it is judged before it is validated", () => {
    const state = inForce(scenario, { pacts: [pact()] });
    const raids = [{ factionId: republic, subTerritoryId: "nowhere" as SubTerritoryId }];
    expect(judge(scenario, state, { advances: [], raids }).breaches).toEqual([]);
  });
});

describe("an ultimatum is unaffected here: drafts without one", () => {
  it("leaves plain drafts as they were", () => {
    const { id, state } = drafted(
      scenario,
      board,
      republic,
      body([republic, north], [{ members: [republic, north], type: "non-aggression" }])
    );
    const result = turn(scenario, marked(state, id, { [republic]: "signed", [north]: "signed" }));
    expect(diplomacyOf(result.finalState).pacts).toMatchObject([
      {
        id: opaque(diplomacyOf(result.finalState).salt, `${diplomacyOf(result.finalState).treaties[0]?.id}.0`),
        members: [republic, north],
        type: "non-aggression"
      }
    ]);
    expect(result.outcomes.find((outcome) => outcome.kind === "pact-formed")).toMatchObject({
      pactType: "non-aggression"
    });
  });
});
