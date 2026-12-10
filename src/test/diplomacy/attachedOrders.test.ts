import { describe, expect, it } from "vitest";
import { maxDebts } from "../../main/engine/diplomacy/breach";
import { createDraft } from "../../main/engine/diplomacy/drafts";
import { declareWar } from "../../main/engine/diplomacy/pacts";
import { planUltimatums } from "../../main/engine/diplomacy/ultimatum";
import { ordersFor, outcomesFor, viewFor } from "../../main/engine/visibility";
import type { Clause, FactionId, GameState, Order, TurnOutcome, TurnResolutionResult } from "../../main/engine/types";
import { applyCommand, createGame, drawEntropy } from "../../main/game/service";
import type { GameCommand, GameId, PlayerId, Seat } from "../../main/game/types";
import { seededEntropy } from "../../sim/entropy";
import { territory } from "../support/support";
import {
  body,
  brokenIn,
  diplomacyOf,
  drafted,
  inForce,
  ledgerOf,
  marked,
  movesInto,
  north,
  pactOf,
  republic,
  south,
  start,
  submit,
  trustNow,
  turn,
  withDiplomacy,
  world
} from "./fixture";

const scenario = world();
const board = start(scenario);
const place = territory("castilla-y-leon");
const unitMove = (factionId: FactionId, unitId: string, from: string, to: string): Order => ({
  factionId,
  from: territory(from),
  kind: "move",
  to: territory(to),
  unitId: unitId as never
});
const march = unitMove(republic, "rep-wad-ras-1", "madrid", "castilla-y-leon");
const ordinary = unitMove(republic, "rep-covadonga-4", "madrid", "castilla-la-mancha");
const diplomatic = new Set([
  "ultimatum-answered",
  "ultimatum-orders",
  "war-declared",
  "war-ended",
  "treaty-failed",
  "treaty-ended",
  "pact-ended",
  "pact-left",
  "pact-formed",
  "promise-broken"
]);
const demand: Clause = { members: [republic, north], type: "non-aggression" };

/** What a viewer reads of the orders and the moves of a turn, with the diplomatic lines left out. */
const reads = (result: TurnResolutionResult, viewer: FactionId): string =>
  JSON.stringify([
    ordersFor(scenario, result.finalState, result.submittedOrders, viewer),
    outcomesFor(scenario, result.finalState, result.outcomes, viewer).filter(
      (outcome: TurnOutcome) => !diplomatic.has(outcome.kind)
    ),
    viewFor(scenario, result.finalState, viewer).units,
    viewFor(scenario, result.finalState, viewer).control
  ]);

describe("A: an attached order that ran is an ordinary executed order", () => {
  it("reads the same to the target and to a third seat as the same two orders given as ordinary orders", () => {
    const { id, state } = drafted(
      scenario,
      board,
      republic,
      body([republic, north], [demand], 2, { ultimatum: { orders: [march] } })
    );
    const attached = turn(scenario, marked(state, id, { [north]: "refused" }), [submit(republic, [ordinary])]);
    const plain = turn(scenario, board, [submit(republic, [ordinary, march])]);
    for (const viewer of [north, south]) expect(reads(attached, viewer)).toBe(reads(plain, viewer));
    expect(attached.submittedOrders).toEqual([ordinary, march]);
  });

  it("does not report a sender with only attached orders as holding still", () => {
    const { id, state } = drafted(
      scenario,
      board,
      republic,
      body([republic, north], [demand], 2, { ultimatum: { orders: [march] } })
    );
    const attached = turn(scenario, marked(state, id, { [north]: "refused" }));
    const plain = turn(scenario, board, [submit(republic, [march])]);
    for (const viewer of [north, south]) expect(reads(attached, viewer)).toBe(reads(plain, viewer));
  });
});

describe("B: an attached order is aimed, and spares a side that signed", () => {
  const three = [republic, north, south] as const;
  const [intoSouth] = movesInto(scenario, board, republic, territory("andalucia"));
  const ultimatumTo = (orders: readonly Order[], answers: Partial<Record<FactionId, "refused" | "signed">>) => {
    const { id, state } = drafted(
      scenario,
      board,
      republic,
      body(three, [{ members: three, type: "non-aggression" }], 2, { ultimatum: { orders } })
    );
    return { id, state: marked(state, id, answers) };
  };

  it("runs the order aimed at the side that refused and drops the one aimed at the side that signed", () => {
    expect(intoSouth).toBeDefined();
    const { state } = ultimatumTo([march, intoSouth as Order], { [north]: "signed", [south]: "refused" });
    const [plan] = planUltimatums(scenario, state, []);
    expect(plan?.run).toEqual([intoSouth]);
    expect(plan?.dropped).toBe(1);
    const result = turn(scenario, state);
    expect(brokenIn(result)).toEqual([]);
    expect(result.outcomes.find((outcome) => outcome.kind === "ultimatum-orders")).toMatchObject({
      ordersDropped: 1,
      ordersRun: 1
    });
    expect(diplomacyOf(result.finalState).wars).toEqual([[republic, south]]);
  });

  it("runs the order against the other side when the roles are reversed", () => {
    const { state } = ultimatumTo([march, intoSouth as Order], { [north]: "refused", [south]: "signed" });
    expect(planUltimatums(scenario, state, [])[0]?.run).toEqual([march]);
  });

  it("runs an order aimed at nobody in particular if anyone refused, and none if everyone signed", () => {
    const home = unitMove(republic, "rep-covadonga-4", "madrid", "castilla-la-mancha");
    expect(
      planUltimatums(scenario, ultimatumTo([home], { [north]: "signed", [south]: "refused" }).state, [])[0]?.run
    ).toEqual([home]);
    expect(
      planUltimatums(scenario, ultimatumTo([home], { [north]: "signed", [south]: "signed" }).state, [])[0]?.run
    ).toEqual([]);
  });

  it("shows the side that signed the same view and report whether or not an order aimed at it was dropped", () => {
    const withAimed = turn(
      scenario,
      ultimatumTo([march, intoSouth as Order], { [north]: "signed", [south]: "refused" }).state
    );
    const without = turn(scenario, ultimatumTo([intoSouth as Order], { [north]: "signed", [south]: "refused" }).state);
    const seen = (result: TurnResolutionResult): string =>
      JSON.stringify([
        outcomesFor(scenario, result.finalState, result.outcomes, north),
        viewFor(scenario, result.finalState, north),
        ordersFor(scenario, result.finalState, result.submittedOrders, north)
      ]);
    expect(seen(withAimed)).toBe(seen(without));
  });
});

describe("C and D: the salt and the anti-farming rules, pinned", () => {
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
  const goal = territory("madrid");

  it("pays a joint attack carried out once per pair a turn, whatever number of pacts name it", () => {
    const pacts = ["p1", "p2"].map((id) =>
      pactOf(id, [north, south], { target: { territoryId: goal, turn: 1 }, type: "aggression" })
    );
    const state = inForce(scenario, { pacts }, staged());
    const orders = [
      submit(north, movesInto(scenario, staged(), north, goal).slice(0, 1)),
      submit(south, movesInto(scenario, staged(), south, goal).slice(0, 1))
    ];
    const result = turn(scenario, state, orders);
    expect(ledgerOf(result.finalState)?.entries.filter((entry) => entry.kind === "carried-out")).toHaveLength(2);
    expect(trustNow(result.finalState, north, south)).toBe(62);
  });

  it("counts a joint attack against the limit of pacts", () => {
    const full = inForce(scenario, { pacts: ["a", "b", "c"].map((id) => pactOf(id, [republic, south])) });
    const result = createDraft(
      scenario,
      full,
      republic,
      body([republic, north], [{ attackers: [republic, north], territoryId: place, turn: 2, type: "joint-attack" }])
    );
    expect(result).toMatchObject({ ok: false, refusal: { code: "too-many-pacts" } });
  });

  it("keeps a defensive pact's debts to the limit, whatever it is raised to", () => {
    const debts = Array.from({ length: maxDebts }, (_, index) => ({
      by: south,
      due: 9,
      for: republic,
      vs: `x${String(index)}` as FactionId
    }));
    const state = inForce(scenario, { pacts: [pactOf("p1", [republic, south], { owed: debts, type: "defensive" })] });
    const [onRepublic] = movesInto(scenario, state, north, territory("madrid"));
    const result = turn(scenario, state, [submit(north, [onRepublic as Order])]);
    expect(diplomacyOf(result.finalState).pacts?.[0]?.owed).toHaveLength(maxDebts);
  });

  it("drops a leaver's debts, both when it leaves by intent and when it leaves to go to war", () => {
    const owed = [
      { by: south, due: 5, for: republic, vs: north },
      { by: republic, due: 5, for: south, vs: north }
    ];
    const pact = pactOf("p1", [republic, south, north], { owed, type: "defensive" });
    const leaving = turn(
      scenario,
      withDiplomacy(inForce(scenario, { pacts: [pact] }), {
        ...diplomacyOf(inForce(scenario, { pacts: [pact] })),
        intents: [{ by: south, how: "now", id: "p1" }]
      })
    );
    expect(diplomacyOf(leaving.finalState).pacts?.[0]?.owed).toBeUndefined();
    const { id, state } = drafted(
      scenario,
      inForce(scenario, { pacts: [pact] }),
      republic,
      body([republic, north], [demand], 2, { ultimatum: { orders: [] } })
    );
    const war = turn(scenario, marked(state, id, { [north]: "refused" }));
    expect(diplomacyOf(war.finalState).pacts?.[0]).toMatchObject({ members: [south, north] });
    expect(diplomacyOf(war.finalState).pacts?.[0]?.owed).toBeUndefined();
  });
});

describe("D: war itself drops the breaker's debts", () => {
  it("leaves a pact with only the debts of those who stay", () => {
    const owed = [
      { by: south, due: 5, for: republic, vs: north },
      { by: south, due: 5, for: north, vs: republic },
      { by: north, due: 5, for: south, vs: republic }
    ];
    const state = inForce(scenario, { pacts: [pactOf("p1", [republic, south, north], { owed, type: "defensive" })] });
    const war = declareWar(state, republic, north, 1);
    expect(diplomacyOf(war.board).pacts?.[0]?.members).toEqual([south, north]);
    expect(diplomacyOf(war.board).pacts?.[0]?.owed).toEqual([
      { by: south, due: 5, for: north, vs: republic },
      { by: north, due: 5, for: south, vs: republic }
    ]);
  });
});

describe("E: a draft naming a side that has ended its turn, through the service", () => {
  const [ana, ben] = ["ana" as PlayerId, "ben" as PlayerId];
  const human = (playerId: PlayerId): Seat => ({ kind: "human", playerId });
  const entropy = () => drawEntropy(seededEntropy(2));

  it("is refused for a plain draft and an ultimatum, and allowed while the side is still planning", () => {
    const record = createGame(
      scenario,
      {
        gameId: "g" as GameId,
        scenarioVersion: "v",
        seats: { [republic]: human(ana), [north]: human(ben), [south]: { kind: "computer" } },
        timerMinutes: 0
      },
      0,
      seededEntropy(1)()
    );
    const draft = (extra: object): GameCommand => ({
      body: body([republic, north], [demand], 2, extra),
      factionId: republic,
      kind: "draft-treaty",
      turnNumber: 1
    });
    const code = (game: typeof record, command: GameCommand): string => {
      const result = applyCommand(scenario, game, ana, command, 0, entropy());
      return result.ok
        ? "accepted"
        : result.refusal.code === "bad-treaty"
          ? result.refusal.refusal.code
          : result.refusal.code;
    };
    expect(code(record, draft({}))).toBe("accepted");
    const ended = applyCommand(
      scenario,
      record,
      ben,
      { factionId: north, kind: "end-turn", orders: [], revision: 1, turnNumber: 1 },
      0,
      entropy()
    );
    expect(ended.ok).toBe(true);
    if (!ended.ok) return;
    expect(code(ended.record, draft({}))).toBe("party-committed");
    expect(code(ended.record, draft({ ultimatum: { orders: [] } }))).toBe("party-committed");
  });
});
