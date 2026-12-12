import { describe, expect, it } from "vitest";
import { incomeFor } from "../../main/engine/economy/income";
import { diplomacyOf, isActive } from "../../main/engine/diplomacy/state";
import { holderOf, holdsWhole } from "../../main/engine/partition/holders";
import { onGroundBoard } from "../../main/engine/units/lookup";
import type {
  AirMissionOrder,
  Clause,
  FactionId,
  GameState,
  PlayerSubmission,
  Scenario,
  TurnOutcome,
  TurnResolutionResult,
  UnitTypeId
} from "../../main/engine/types";
import { raisedUnitId } from "../../main/engine/recruitment/unitIds";
import { validateOrder } from "../../main/engine/validation";
import { faction, move, territory, unit } from "../support/support";
import {
  airWorld,
  body,
  pactOf,
  drafted,
  funds,
  manpower,
  marked,
  north,
  outcomeKinds,
  republic,
  rules,
  signed,
  south,
  start,
  tinyWorld,
  transfer,
  treasuryOf,
  turn,
  withDiplomacy,
  withTreasury,
  world
} from "./fixture";

const scenario = world();
const board = start(scenario);

/** A treaty signed by its parties and revealed in turn 1. */
function revealed(
  draftBody: Parameters<typeof body>[1],
  parties: readonly FactionId[] = [republic, north],
  lifetime = 2,
  state: GameState = board,
  scene: Scenario = scenario,
  orders: readonly PlayerSubmission[] = []
): TurnResolutionResult {
  return turn(scene, signed(scene, state, parties[0] as FactionId, body(parties, draftBody, lifetime)), orders);
}

/** The same turn with no treaty: what the treasuries would have been. */
const baseline = (
  state: GameState = board,
  scene: Scenario = scenario,
  orders: readonly PlayerSubmission[] = []
): TurnResolutionResult => turn(scene, withoutTreaties(state), orders);
const withoutTreaties = (state: GameState): GameState =>
  Object.fromEntries(Object.entries(state).filter(([name]) => name !== "diplomacy")) as unknown as GameState;

const next = (result: TurnResolutionResult, change: Partial<GameState> = {}): GameState => ({
  ...result.finalState,
  turnNumber: result.finalState.turnNumber + 1,
  ...change
});

describe("revealing marks", () => {
  it("makes a treaty of a draft every party signed, and the draft is gone", () => {
    const result = revealed([{ members: [republic, north], type: "non-aggression" }]);
    expect(diplomacyOf(result.finalState).drafts).toEqual([]);
    expect(diplomacyOf(result.finalState).treaties).toEqual([
      {
        author: republic,
        clauses: [{ members: [republic, north], type: "non-aggression" }],
        endTurn: 3,
        id: "republic-t1",
        parties: [republic, north],
        signedTurn: 1
      }
    ]);
    expect(outcomeKinds(result)).toContain("treaty-signed");
  });

  it("counts a party that did not mark the draft as having refused it, and shows its parties every mark", () => {
    const { id, state } = drafted(
      scenario,
      board,
      republic,
      body([republic, north, south], [{ members: [republic, north], type: "non-aggression" }])
    );
    const result = turn(scenario, marked(state, id, { [republic]: "signed", [north]: "signed" }));
    expect(diplomacyOf(result.finalState).treaties).toEqual([]);
    expect(result.outcomes.find((outcome) => outcome.kind === "treaty-failed")).toEqual({
      draftId: id,
      kind: "treaty-failed",
      marks: { [republic]: "signed", [north]: "signed", [south]: "unmarked" },
      parties: [republic, north, south],
      reason: { code: "not-signed" }
    });
  });

  it("fails a draft that anyone refused or abandoned", () => {
    for (const mark of ["refused", "abandoned"] as const) {
      const { id, state } = drafted(
        scenario,
        board,
        republic,
        body([republic, north], [{ members: [republic, north], type: "non-aggression" }])
      );
      const result = turn(scenario, marked(state, id, { [republic]: "signed", [north]: mark }));
      expect(treatiesOf(result)).toEqual([]);
      expect(result.outcomes.find((outcome) => outcome.kind === "treaty-failed")).toMatchObject({
        marks: { [north]: mark }
      });
    }
  });

  it("fails a signed draft that can no longer be carried out, and says why", () => {
    const { id, state } = drafted(scenario, board, north, body([republic, north], [transfer(north, republic, 5)]));
    const signedBoth = marked(state, id, { [republic]: "signed", [north]: "signed" });
    const reason = (result: TurnResolutionResult) =>
      (
        result.outcomes.find((outcome) => outcome.kind === "treaty-failed") as Extract<
          TurnOutcome,
          { kind: "treaty-failed" }
        >
      ).reason;
    expect(reason(turn(scenario, withTreasury(signedBoth, north, { funds: 2 })))).toEqual({ code: "payment-short" });
    const ground = signed(
      scenario,
      board,
      north,
      body(
        [republic, north],
        [
          {
            from: north,
            territoryId: territory("la-rioja"),
            to: republic,
            type: "hand-ground"
          }
        ]
      )
    );
    const lost = {
      ...ground,
      subTerritories: Object.fromEntries(
        Object.entries(ground.subTerritories).map(([key, site]) => [
          key,
          key.startsWith("la-rioja") ? { ...site, holder: republic } : site
        ])
      )
    };
    expect(reason(turn(scenario, lost))).toEqual({ code: "no-longer-valid", refusal: { code: "ground-not-held" } });
  });

  it("holds the gift cap across every treaty of one reveal, and the number of treaties in force", () => {
    const first = signed(scenario, board, republic, body([republic, north], [transfer(republic, north, 15)]));
    const both = signed(scenario, first, north, body([north, republic], [transfer(republic, north, 15)]));
    const result = turn(scenario, both);
    expect(treatiesOf(result).map((treaty) => treaty.id)).toEqual(["republic-t1"]);
    expect(result.outcomes.find((outcome) => outcome.kind === "treaty-failed")).toMatchObject({
      reason: { code: "gift-cap" }
    });
    let crowded = board;
    for (const [author, other] of [
      [republic, north],
      [north, republic],
      [republic, south],
      [south, republic]
    ] as const)
      crowded = signed(
        scenario,
        crowded,
        author,
        body([author, other], [{ members: [author, other], type: "non-aggression" }])
      );
    const full = turn(scenario, crowded);
    expect(treatiesOf(full)).toHaveLength(rules.limits.maxTreatiesPerSide);
    expect(full.outcomes.filter((outcome) => outcome.kind === "treaty-failed")).toMatchObject([
      { reason: { code: "too-many-treaties" } },
      { reason: { code: "too-many-treaties" } }
    ]);
  });

  it("gives the same result from the same entropy, and no randomness enters a treaty", () => {
    const state = signed(
      scenario,
      board,
      republic,
      body([republic, north], [transfer(republic, north, 5), { a: republic, b: north, type: "trade-agreement" }])
    );
    expect(turn(scenario, state, [], 3)).toEqual(turn(scenario, state, [], 3));
    expect(treatiesOf(turn(scenario, state, [], 3))).toEqual(treatiesOf(turn(scenario, state, [], 4)));
  });

  it("leaves a scenario without a diplomacy block exactly as it was", () => {
    const plain = { ...scenario, diplomacy: undefined } as unknown as Scenario;
    const result = turn(plain, board);
    expect("diplomacy" in result.finalState).toBe(false);
    expect(turn(plain, board)).toEqual(turn(plain, board, [], 1));
    expect(outcomeKinds(result).filter((kind) => kind.startsWith("treaty"))).toEqual([]);
  });
});

/** A treaty in force already, as a state with it signed on turn 1 that is now turn 1 (it pays this turn). */
function inForce(state: GameState, clause: Clause, parties: readonly FactionId[]): GameState {
  return withDiplomacy(state, {
    drafts: [],
    next: { [republic]: 10 },
    treaties: [
      { author: parties[0] as FactionId, clauses: [clause], endTurn: 4, id: "republic-t9", parties, signedTurn: 1 }
    ]
  });
}

const treatiesOf = (result: TurnResolutionResult) => diplomacyOf(result.finalState).treaties;

describe("binding clauses, carried out", () => {
  it("transfer: moves Funds or Manpower at reveal, and nothing else is changed", () => {
    for (const resourceId of [funds, manpower]) {
      const result = revealed([transfer(republic, north, 5, resourceId)]);
      const plain = baseline();
      expect(treasuryOf(result.finalState, republic, resourceId)).toBe(
        treasuryOf(plain.finalState, republic, resourceId) - 5
      );
      expect(treasuryOf(result.finalState, north, resourceId)).toBe(
        treasuryOf(plain.finalState, north, resourceId) + 5
      );
      expect(result.outcomes).toContainEqual({
        amount: 5,
        cause: "transfer",
        from: republic,
        kind: "treaty-payment",
        resourceId,
        to: north,
        treatyId: "republic-t1"
      });
    }
  });

  it("transfer: refused by the cap before it is ever signed", () => {
    expect(() => drafted(scenario, board, republic, body([republic, north], [transfer(republic, north, 30)]))).toThrow(
      /gift-cap/u
    );
  });

  it("hand-ground: control of the named part passes, and the change is reported as a treaty's", () => {
    const part = scenario.index.subTerritoriesByTerritory.get(territory("la-rioja"))![0]!.id;
    const result = revealed([{ from: north, territoryId: territory("la-rioja"), to: republic, type: "hand-ground" }]);
    expect(holderOf(scenario, result.finalState.subTerritories, part as never)).toBe(republic);
    expect(result.finalState.control[territory("la-rioja")]).toEqual({ factionId: republic, kind: "controlled" });
    expect(result.subTerritoryChanges).toContainEqual({
      after: republic,
      before: north,
      cause: "treaty",
      subTerritoryId: part
    });
    expect(result.controlChanges.map((change) => change.territoryId)).toContain(territory("la-rioja"));
  });

  it("hand-ground: a territory without parts passes whole, and stays handed where no army takes it back", () => {
    const tinyScene = tinyWorld();
    const tinyBoard = start(tinyScene);
    const handing: Clause = {
      from: faction("blue"),
      territoryId: territory("lowlands"),
      to: faction("red"),
      type: "hand-ground"
    };
    const result = turn(
      tinyScene,
      signed(tinyScene, tinyBoard, faction("blue"), body([faction("blue"), faction("red")], [handing]))
    );
    expect(result.finalState.control[territory("lowlands")]).toEqual({ factionId: faction("red"), kind: "controlled" });
    // An army of a third side in the handed ground keeps what it takes.
    const crowded = signed(
      tinyScene,
      {
        ...tinyBoard,
        units: {
          ...tinyBoard.units,
          [unit("red-guard")]: { ...tinyBoard.units[unit("red-guard")]!, territoryId: territory("lowlands") }
        }
      },
      faction("blue"),
      body([faction("blue"), faction("red")], [handing])
    );
    expect(turn(tinyScene, crowded).finalState.control[territory("lowlands")]).toEqual({
      factionId: faction("red"),
      kind: "controlled"
    });
    // The giver's army that marches in the same turn is no reason to give the ground back: it is a crisis.
    const marching: readonly PlayerSubmission[] = [
      { factionId: faction("blue"), orders: [move("blue", "blue-marines", "harbor", "lowlands")] }
    ];
    const back = turn(
      tinyScene,
      signed(tinyScene, tinyBoard, faction("blue"), body([faction("blue"), faction("red")], [handing])),
      marching
    );
    expect(back.finalState.control[territory("lowlands")]).toEqual({ factionId: faction("red"), kind: "controlled" });
    expect(back.finalState.diplomacy?.crises).toContainEqual(
      expect.objectContaining({ holder: faction("red"), other: faction("blue"), territoryId: territory("lowlands") })
    );
  });

  it("hand-ground crisis: the receiver may hold the place without units; unsettled at its deadline it is war; the giver leaving ends it", () => {
    const tinyScene = tinyWorld();
    const [blue, red] = [faction("blue"), faction("red")];
    const harbor = territory("harbor");
    const handing: Clause = { from: blue, territoryId: harbor, to: red, type: "hand-ground" };
    const begun = next(turn(tinyScene, signed(tinyScene, start(tinyScene), blue, body([blue, red], [handing]))));
    expect(begun.diplomacy?.crises?.[0]?.cause).toBe("hand-over");
    // Nobody acts: the receiver has no units in the place, yet the crisis stands and runs to war at its deadline.
    const later = turn(tinyScene, begun);
    expect(later.outcomes).toContainEqual(expect.objectContaining({ how: "war", kind: "crisis-ended" }));
    // The giver moves its units out: the crisis ends as withdrawn, with no war.
    const out = turn(tinyScene, begun, [
      { factionId: blue, orders: [move("blue", "blue-marines", "harbor", "lowlands")] }
    ]);
    expect(out.outcomes).toContainEqual(expect.objectContaining({ how: "withdrawn", kind: "crisis-ended" }));
    expect(out.finalState.diplomacy?.wars).toBeUndefined();
  });

  it("hand-ground: in a territory made of districts, the giver's units inside start a crisis too", () => {
    const garrisoned = Object.values(board.units).find(
      (unit) =>
        unit.factionId === north &&
        holdsWhole(scenario, board, unit.territoryId, north) &&
        onGroundBoard(scenario, board.raised, unit.id)
    );
    expect(garrisoned).toBeDefined();
    const place = garrisoned!.territoryId;
    const result = revealed([{ from: north, territoryId: place, to: republic, type: "hand-ground" }]);
    expect(holdsWhole(scenario, result.finalState, place, republic)).toBe(true);
    expect(result.finalState.diplomacy?.crises).toContainEqual(
      expect.objectContaining({ holder: republic, other: north, territoryId: place })
    );
  });

  it("hand-ground: giver's units left in the handed territory start a crisis, which Military Access settles", () => {
    const tinyScene = tinyWorld();
    const tinyBoard = start(tinyScene);
    const [blue, red] = [faction("blue"), faction("red")];
    const harbor = territory("harbor");
    const handing: Clause = { from: blue, territoryId: harbor, to: red, type: "hand-ground" };
    const result = turn(tinyScene, signed(tinyScene, tinyBoard, blue, body([blue, red], [handing])));
    expect(result.finalState.control[harbor]).toEqual({ factionId: red, kind: "controlled" });
    const crises = result.finalState.diplomacy?.crises ?? [];
    expect(crises).toContainEqual(expect.objectContaining({ holder: red, other: blue, territoryId: harbor }));
    // The receiver grants the giver Military Access: the crisis ends as settled by access.
    const access: Clause = { from: red, to: blue, type: "passage" };
    const settled = turn(tinyScene, signed(tinyScene, next(result), red, body([red, blue], [access])));
    expect(settled.finalState.diplomacy?.crises ?? []).toEqual([]);
    expect(settled.outcomes).toContainEqual(expect.objectContaining({ how: "access", kind: "crisis-ended" }));
  });

  it("passage: the grantee's march goes through the grantor's ground from the next turn, to the treaty's end", () => {
    const march = {
      factionId: republic,
      from: territory("madrid"),
      kind: "move",
      legs: [
        { kind: "land", to: territory("castilla-y-leon") },
        { kind: "land", to: territory("la-rioja") }
      ],
      to: territory("la-rioja"),
      unitId: unit("rep-madrid-security")
    } as const;
    const result = revealed([{ from: north, to: republic, type: "passage" }], [north, republic], 2);
    expect(validateOrder(scenario, board, march)).toMatchObject({
      ok: false,
      refusal: { code: "enemy-ground-on-the-way" }
    });
    // Not yet in force on the turn it is signed; in force on the next two; gone after.
    expect(validateOrder(scenario, { ...result.finalState }, march).ok).toBe(false);
    expect(validateOrder(scenario, next(result), march)).toEqual({ ok: true });
    expect(validateOrder(scenario, next(result, { turnNumber: 3 }), march)).toEqual({ ok: true });
    expect(validateOrder(scenario, next(result, { turnNumber: 4 }), march).ok).toBe(false);
    // Only for the named grantee, and only through the named ground.
    const other = { ...march, factionId: south, unitId: unit("south-legion") } as const;
    expect(validateOrder(scenario, next(result), other).ok).toBe(false);
    expect(
      validateOrder(scenario, next(result), {
        ...march,
        legs: [
          { kind: "land", to: territory("castilla-y-leon") },
          { kind: "land", to: territory("galicia") }
        ],
        to: territory("galicia")
      })
    ).toEqual({ ok: true });
  });

  it("passage: closed while a third side's army stands in the ground, or once the grantor no longer holds it", () => {
    const march = {
      factionId: republic,
      from: territory("madrid"),
      kind: "move",
      legs: [
        { kind: "land", to: territory("castilla-y-leon") },
        { kind: "land", to: territory("la-rioja") }
      ],
      to: territory("la-rioja"),
      unitId: unit("rep-madrid-security")
    } as const;
    const result = revealed([{ from: north, to: republic, type: "passage" }], [north, republic], 3);
    const crowded = next(result, {
      units: {
        ...result.finalState.units,
        [unit("south-legion")]: {
          ...result.finalState.units[unit("south-legion")]!,
          territoryId: territory("castilla-y-leon")
        }
      }
    });
    expect(validateOrder(scenario, crowded, march).ok).toBe(false);
    const lost = next(result, {
      subTerritories: Object.fromEntries(
        Object.entries(result.finalState.subTerritories).map(([key, site]) => [
          key,
          key.startsWith("burgos") || key.startsWith("castilla-y-leon") ? { ...site, holder: south } : site
        ])
      )
    });
    expect(validateOrder(scenario, lost, march).ok).toBe(false);
  });

  it("trade agreement: each side gains a share of the partner's income each turn while linked, for the treaty's turns", () => {
    const first = revealed([{ a: republic, b: north, type: "trade-agreement" }], [republic, north], 2);
    const plain = baseline();
    // Half the partner's income, rounded down: each side earns on the other's.
    const share = (result: TurnResolutionResult, partner: FactionId) =>
      Math.floor((incomeFor(scenario, result.finalState, partner).paid[funds] ?? 0) / 2);
    expect(share(first, north)).toBeGreaterThan(0);
    expect(share(first, north)).not.toBe(share(first, republic));
    expect(treasuryOf(first.finalState, republic)).toBe(treasuryOf(plain.finalState, republic) + share(first, north));
    expect(treasuryOf(first.finalState, north)).toBe(treasuryOf(plain.finalState, north) + share(first, republic));
    const second = turn(scenario, next(first));
    expect(treasuryOf(second.finalState, north)).toBe(
      treasuryOf(baseline(next(first)).finalState, north) + share(second, republic)
    );
    const third = turn(scenario, next(second));
    expect(treasuryOf(third.finalState, north)).toBe(treasuryOf(baseline(next(second)).finalState, north));
    expect(outcomeKinds(third)).toContain("treaty-ended");
    expect(treatiesOf(third)).toEqual([]);
  });

  it("trade agreement: pays nothing once the sides are no longer linked", () => {
    const portless = {
      ...board,
      subTerritories: Object.fromEntries(
        Object.entries(board.subTerritories).map(([key, site]) => [key, { ...site, port: 0 }])
      )
    };
    const result = turn(scenario, inForce(portless, { a: north, b: south, type: "trade-agreement" }, [north, south]));
    expect(result.outcomes.filter((outcome) => outcome.kind === "treaty-payment")).toEqual([]);
  });

  it("subsidy: pays its amount each turn of the treaty; a payment that cannot be made is reported and not made", () => {
    const first = revealed(
      [{ amount: 3, from: republic, resourceId: funds, to: north, type: "subsidy" }],
      [republic, north],
      3
    );
    const plain = baseline();
    expect(treasuryOf(first.finalState, north)).toBe(treasuryOf(plain.finalState, north) + 3);
    expect(first.outcomes).toContainEqual({
      amount: 3,
      cause: "subsidy",
      from: republic,
      kind: "treaty-payment",
      resourceId: funds,
      to: north,
      treatyId: "republic-t1"
    });
    // South has nothing in hand and earns far less than 50.
    const broke = turn(
      scenario,
      withTreasury(
        inForce(board, { amount: 50, from: south, resourceId: funds, to: north, type: "subsidy" }, [south, north]),
        south,
        { funds: 0 }
      )
    );
    expect(broke.outcomes).toContainEqual({
      amount: 50,
      from: south,
      kind: "treaty-payment-missed",
      resourceId: funds,
      to: north,
      treatyId: "republic-t9"
    });
    const stillPaid = turn(scenario, next(first));
    expect(treasuryOf(stillPaid.finalState, north)).toBe(treasuryOf(baseline(next(first)).finalState, north) + 3);
  });
});

describe("promises, recorded", () => {
  const recorded = (clause: Clause, parties: readonly FactionId[] = [republic, north]) =>
    treatiesOf(revealed([clause], parties))[0]?.clauses;

  it("non-aggression, joint attack and leave a pact are kept with their parties and end turn", () => {
    expect(recorded({ members: [republic, north], type: "non-aggression" })).toEqual([
      { members: [republic, north], type: "non-aggression" }
    ]);
    const attack: Clause = {
      attackers: [republic, north],
      territoryId: territory("extremadura"),
      turn: 2,
      type: "joint-attack"
    };
    expect(recorded(attack)).toEqual([attack]);
    const pact = withDiplomacy(board, { drafts: [], next: {}, pacts: [pactOf("p1", [republic, south])], treaties: [] });
    const leaving: Clause = { pactId: "p1", party: republic, type: "leave-pact" };
    expect(treatiesOf(revealed([leaving], [republic, north], 2, pact))[0]?.clauses).toEqual([leaving]);
  });

  it("open books: the viewer reads the other side's treasury and queues from the next turn on", async () => {
    const { viewFor } = await import("../../main/engine/visibility");
    const result = revealed([{ shown: north, type: "open-books", viewer: republic }]);
    const later = next(result);
    expect(viewFor(scenario, later, republic).treasuries[north]).toEqual(later.treasuries[north]);
    expect(viewFor(scenario, later, south).treasuries[north]).toBeUndefined();
    expect(viewFor(scenario, later, north).treasuries[republic]).toBeUndefined();
    expect(viewFor(scenario, result.finalState, republic).treasuries[north]).toBeUndefined();
  });
});

describe("paid on delivery", () => {
  /** Asked on turn 1 for turn 2: the payment is held, then the actor's turn-2 orders decide. */
  const request = (
    kind: "attack" | "raid" | "stay-out",
    territoryId: string,
    actor: FactionId = north,
    turnNo = 2
  ): Clause => ({
    action: { kind, territoryId: territory(territoryId) },
    actor,
    amount: 1,
    payer: south,
    resourceId: funds,
    turn: turnNo,
    type: "act-for-me"
  });
  const attacks: readonly PlayerSubmission[] = [
    { factionId: north, orders: [move("north", "north-san-marcial-22", "castilla-y-leon", "madrid")] }
  ];
  const later = (
    clause: Clause,
    orders: readonly PlayerSubmission[],
    parties: readonly FactionId[] = [south, north],
    scene: Scenario = scenario
  ) => {
    const first = revealed([clause], parties, 2, start(scene), scene);
    return { first, second: turn(scene, next(first), orders) };
  };

  it("holds the payment from the signing, and releases it to the actor once the attack is seen", () => {
    const { first, second } = later(request("attack", "madrid"), attacks);
    expect(treasuryOf(first.finalState, south)).toBe(treasuryOf(baseline().finalState, south) - 1);
    expect(treatiesOf(first)[0]?.held).toEqual([0]);
    expect(second.outcomes).toContainEqual({
      actor: north,
      clause: 0,
      delivered: true,
      kind: "treaty-action",
      payer: south,
      treatyId: "south-t1"
    });
    expect(treasuryOf(second.finalState, north)).toBe(treasuryOf(baseline(next(first)).finalState, north) + 1);
    expect(treatiesOf(second)[0]?.held).toBeUndefined();
  });

  it("gives the payment back when no attack was seen", () => {
    const { first, second } = later(request("attack", "madrid"), []);
    expect(second.outcomes).toContainEqual({
      actor: north,
      clause: 0,
      delivered: false,
      kind: "treaty-action",
      payer: south,
      treatyId: "south-t1"
    });
    expect(treasuryOf(second.finalState, south)).toBe(treasuryOf(baseline(next(first)).finalState, south) + 1);
  });

  it("stay out: delivered when the actor neither enters nor stands there, and not when it moves in or stands there", () => {
    expect(later(request("stay-out", "madrid"), []).second.outcomes).toContainEqual(
      expect.objectContaining({ delivered: true, kind: "treaty-action" })
    );
    expect(later(request("stay-out", "madrid"), attacks).second.outcomes).toContainEqual(
      expect.objectContaining({ delivered: false, kind: "treaty-action" })
    );
    expect(later(request("stay-out", "castilla-y-leon"), []).second.outcomes).toContainEqual(
      expect.objectContaining({ delivered: false, kind: "treaty-action" })
    );
  });

  it("stay out: a regiment the actor finishes training there this turn is standing there", () => {
    const into = territory("castilla-y-leon");
    const typeId = "infantry-regiment" as UnitTypeId;
    const first = revealed([request("stay-out", into)], [south, north], 2);
    const before = next(first);
    const ready: GameState = {
      ...before,
      // Only the new regiment stands there, so the clause reads its record from this turn's raised units.
      units: Object.fromEntries(Object.entries(before.units).filter(([, unit]) => unit.territoryId !== into)),
      training: [
        {
          factionId: north,
          paid: {},
          paused: false,
          territoryId: into,
          turnsLeft: 1,
          typeId,
          unitId: raisedUnitId(north, typeId, 1)
        }
      ]
    };
    const result = turn(scenario, ready, []);
    expect(result.outcomes).toContainEqual(expect.objectContaining({ kind: "training-completed", typeId }));
    expect(result.outcomes).toContainEqual(expect.objectContaining({ delivered: false, kind: "treaty-action" }));
  });

  it("raid: delivered when the actor's aircraft raid in the named territory", () => {
    const scene = airWorld();
    const mission: AirMissionOrder = {
      factionId: republic,
      kind: "air-mission",
      mission: { kind: "raid", subTerritoryId: "burgos" as never },
      unitId: unit("rep-breguet-bombers")
    };
    const clause = request("raid", "castilla-y-leon", republic);
    expect(
      later(clause, [{ factionId: republic, orders: [mission] }], [south, republic], scene).second.outcomes
    ).toContainEqual(expect.objectContaining({ delivered: true, kind: "treaty-action" }));
    expect(later(clause, [], [south, republic], scene).second.outcomes).toContainEqual(
      expect.objectContaining({ delivered: false, kind: "treaty-action" })
    );
  });
});

describe("when a treaty starts and pays", () => {
  // The rule: everything starts the turn after signing. A treaty signed in the results of turn T is
  // in force for orders from T+1 to its end turn (T + lifetime); a subsidy or trade agreement pays at
  // the income step of T and each turn after, up to the turn before its end (lifetime payments); the
  // treaty is removed at the income step of its end turn.
  it("pins the windows for a lifetime of 3 signed on turn 1", () => {
    const treaty = { endTurn: 4, signedTurn: 1 };
    expect([1, 2, 3, 4, 5].map((turnNo) => isActive(treaty, turnNo))).toEqual([false, true, true, true, false]);
    const sub: Clause = { amount: 1, from: republic, resourceId: funds, to: north, type: "subsidy" };
    let state = signed(scenario, board, republic, body([republic, north], [sub], 3));
    const paid: boolean[] = [];
    const ended: boolean[] = [];
    for (let turnNo = 1; turnNo <= 5; turnNo += 1) {
      const result = turn(scenario, state);
      paid.push(result.outcomes.some((outcome) => outcome.kind === "treaty-payment"));
      ended.push(result.outcomes.some((outcome) => outcome.kind === "treaty-ended"));
      state = next(result);
    }
    expect(paid).toEqual([true, true, true, false, false]);
    expect(ended).toEqual([false, false, false, true, false]);
  });

  it("refuses an action or an attack on the turn it is signed", () => {
    const attack: Clause = {
      attackers: [republic, north],
      territoryId: territory("madrid"),
      turn: 1,
      type: "joint-attack"
    };
    expect(() => drafted(scenario, board, republic, body([republic, north], [attack]))).toThrow(/turn-out-of-range/u);
  });
});
