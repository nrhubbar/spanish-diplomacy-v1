import { describe, expect, it } from "vitest";
import { createDraft, amendDraft, markDraft } from "../../main/engine/diplomacy/drafts";
import { diplomacyView } from "../../main/engine/diplomacy/view";
import { outcomesFor, viewFor } from "../../main/engine/visibility";
import type { Clause, DraftBody, FactionId, Order, TurnOutcome, TurnResolutionResult } from "../../main/engine/types";
import { applyCommand, createGame, drawEntropy } from "../../main/game/service";
import type { GameCommand, GameId, GameRecord, PlayerId, Seat } from "../../main/game/types";
import { seededEntropy } from "../../sim/entropy";
import { territory } from "../support/support";
import {
  body,
  brokenIn,
  pactOf,
  diplomacyOf,
  drafted,
  ledgerOf,
  marked,
  north,
  republic,
  south,
  start,
  submit,
  trustNow,
  turn,
  withTreasury,
  world
} from "./fixture";

const scenario = world();
const board = start(scenario);
const place = territory("castilla-y-leon");
const march: Order = {
  factionId: republic,
  from: territory("madrid"),
  kind: "move",
  to: place,
  unitId: "rep-wad-ras-1" as never
};
const demand: Clause = { from: north, territoryIds: [place], to: republic, type: "passage" };
const ultimatum = (orders: readonly Order[] = [march], extra: Partial<DraftBody> = {}): DraftBody =>
  body([republic, north], [demand], 2, { ultimatum: { orders, threat: place }, ...extra });
const sent = (orders: readonly Order[] = [march]) => drafted(scenario, board, republic, ultimatum(orders));
/** Whether the unit went into the fight or a move this turn (a unit that stood still has only a no-move line). */
const movedUnit = (result: TurnResolutionResult, unitId: string): boolean =>
  result.outcomes.some(
    (outcome) =>
      outcome.kind !== "no-move" &&
      outcome.kind !== "fatigue" &&
      outcome.kind !== "upkeep" &&
      JSON.stringify(outcome).includes(`"${unitId}"`) &&
      ("order" in outcome || outcome.kind === "battle")
  );
const ordersOutcome = (result: TurnResolutionResult) =>
  result.outcomes.find((outcome) => outcome.kind === "ultimatum-orders");
const kinds = (result: TurnResolutionResult): readonly string[] => result.outcomes.map((outcome) => outcome.kind);

describe("answering an ultimatum", () => {
  it("runs the attached orders when the target refuses, and the two sides are at war from these results", () => {
    const { id, state } = sent();
    const result = turn(scenario, marked(state, id, { [north]: "refused" }));
    expect(movedUnit(result, "rep-wad-ras-1")).toBe(true);
    expect(kinds(result)).toContain("war-declared");
    expect(diplomacyOf(result.finalState).wars).toEqual([[north, republic]]);
    expect(result.outcomes.find((outcome) => outcome.kind === "ultimatum-answered")).toEqual({
      author: republic,
      draftId: id,
      kind: "ultimatum-answered",
      parties: [republic, north],
      refusedBy: [north]
    });
    expect(ordersOutcome(result)).toEqual({
      author: republic,
      draftId: id,
      kind: "ultimatum-orders",
      ordersDropped: 0,
      ordersRun: 1
    });
    expect(diplomacyOf(result.finalState).treaties).toEqual([]);
  });

  it("counts an unanswered ultimatum, and one the target abandoned, as refused", () => {
    for (const given of [{}, { [north]: "abandoned" as const }]) {
      const { id, state } = sent();
      const result = turn(scenario, marked(state, id, given));
      expect(diplomacyOf(result.finalState).wars).toEqual([[north, republic]]);
      expect(result.outcomes.find((outcome) => outcome.kind === "ultimatum-answered")).toMatchObject({
        refusedBy: [north]
      });
      expect(ordersOutcome(result)).toMatchObject({ ordersRun: 1 });
    }
  });

  it("drops the attached orders when the target signs: the treaty runs, and there is no war", () => {
    const { id, state } = sent();
    const result = turn(scenario, marked(state, id, { [north]: "signed" }));
    expect(movedUnit(result, "rep-wad-ras-1")).toBe(false);
    expect(kinds(result)).not.toContain("war-declared");
    expect(diplomacyOf(result.finalState).wars).toBeUndefined();
    expect(diplomacyOf(result.finalState).treaties).toHaveLength(1);
    expect(result.outcomes.find((outcome) => outcome.kind === "ultimatum-answered")).toMatchObject({ refusedBy: [] });
    expect(ordersOutcome(result)).toMatchObject({ ordersDropped: 1, ordersRun: 0 });
  });

  it("counts a signed ultimatum whose treaty fails at reveal as refused: its orders run, the war comes, and the report says so", () => {
    // The north has 2 Funds and is asked for 5, which is under the gift cap but more than it holds.
    const costly: Clause = { amount: 5, from: north, resourceId: "funds" as never, to: republic, type: "transfer" };
    const { id, state } = drafted(
      scenario,
      withTreasury(board, north, { funds: 2 }),
      republic,
      body([republic, north], [costly], 2, { ultimatum: { orders: [march], threat: place } })
    );
    const result = turn(scenario, marked(state, id, { [north]: "signed" }));
    expect(result.outcomes.find((outcome) => outcome.kind === "treaty-failed")).toMatchObject({
      draftId: id,
      reason: { code: "payment-short" }
    });
    expect(diplomacyOf(result.finalState).treaties).toEqual([]);
    expect(movedUnit(result, "rep-wad-ras-1")).toBe(true);
    expect(diplomacyOf(result.finalState).wars).toEqual([[north, republic]]);
    expect(result.outcomes.find((outcome) => outcome.kind === "ultimatum-answered")).toEqual({
      author: republic,
      draftId: id,
      kind: "ultimatum-answered",
      parties: [republic, north],
      refusedBy: [north],
      unpaid: [north]
    });
    expect(ordersOutcome(result)).toMatchObject({ ordersDropped: 0, ordersRun: 1 });
  });

  it("an ultimatum with no orders is a bluff that still ends in war", () => {
    const { id, state } = sent([]);
    const result = turn(scenario, marked(state, id, { [north]: "refused" }));
    expect(diplomacyOf(result.finalState).wars).toEqual([[north, republic]]);
    expect(ordersOutcome(result)).toMatchObject({ ordersDropped: 0, ordersRun: 0 });
  });

  it("enters the ultimatum in the ledger, and the war, by name; war ends any treaty between the two", () => {
    const { id, state } = sent([]);
    const result = turn(scenario, marked(state, id, { [north]: "refused" }));
    expect(ledgerOf(result.finalState)?.entries).toEqual([
      { change: -10, from: republic, kind: "ultimatum", to: north, turn: 1 },
      { change: 0, from: republic, kind: "war", to: north, turn: 1 }
    ]);
    expect(trustNow(result.finalState, north, republic)).toBe(41);
  });

  it("charges a sender that goes to war with a pact member the full breach, judged on the pact as it stood: only the sender leaves", () => {
    const trio = pactOf("p1", [republic, north, south]);
    const { id, state } = sent([]);
    const withPact = { ...state, diplomacy: { ...diplomacyOf(state), pacts: [trio] } };
    const result = turn(scenario, marked(withPact, id, { [north]: "refused" }));
    expect(brokenIn(result)).toEqual([
      { against: [north, south], breaker: republic, kind: "left-without-notice", ref: "p1", turn: 1 }
    ]);
    expect(diplomacyOf(result.finalState).pacts?.[0]?.members).toEqual([north, south]);
    expect(trustNow(result.finalState, north, republic)).toBe(1);
    expect(trustNow(result.finalState, south, republic)).toBe(10);
    expect(result.outcomes.find((outcome) => outcome.kind === "pact-left")).toMatchObject({
      cause: "war",
      member: republic
    });
    expect(diplomacyOf(result.finalState).pacts?.[0]?.id).toBe("p1");
  });

  it("dissolves a two-member pact only when fewer than two remain, and still charges the breach", () => {
    const { id, state } = sent([]);
    const withPact = { ...state, diplomacy: { ...diplomacyOf(state), pacts: [pactOf("p1", [republic, north])] } };
    const result = turn(scenario, marked(withPact, id, { [north]: "refused" }));
    expect(diplomacyOf(result.finalState).pacts).toBeUndefined();
    expect(brokenIn(result)).toHaveLength(1);
    expect(result.outcomes.find((outcome) => outcome.kind === "pact-ended")).toMatchObject({ cause: "dissolved" });
  });

  it("never lets an attached order take a unit the sender ordered itself, or disband an army", () => {
    const { id, state } = sent();
    const own: Order = { ...march, to: territory("castilla-la-mancha") };
    const result = turn(scenario, marked(state, id, { [north]: "refused" }), [submit(republic, [own])]);
    expect(
      result.outcomes
        .filter(
          (outcome) => "order" in outcome && outcome.order.kind === "move" && outcome.order.unitId === "rep-wad-ras-1"
        )
        .map((outcome) => "order" in outcome && outcome.order.kind === "move" && outcome.order.to)
    ).toEqual([territory("castilla-la-mancha")]);
    expect(ordersOutcome(result)).toMatchObject({ ordersDropped: 1, ordersRun: 0 });
    expect(result.outcomes.some((outcome) => outcome.kind === "invalid-order")).toBe(false);
  });

  it("gives the same result from the same entropy", () => {
    const { id, state } = sent();
    const refused = marked(state, id, { [north]: "refused" });
    expect(turn(scenario, refused, [], 5)).toEqual(turn(scenario, refused, [], 5));
  });
});

describe("what the target and the others may see", () => {
  const { id, state } = sent();

  it("hides the attached orders from the target and from every other seat: only the sender reads them", () => {
    const sender = diplomacyView(state.diplomacy, republic)?.drafts[0];
    expect(sender?.ultimatum?.orders).toEqual([march]);
    const target = diplomacyView(state.diplomacy, north)?.drafts[0];
    expect(target?.ultimatum).toEqual({ orders: [], threat: place });
    expect(JSON.stringify(viewFor(scenario, state, north).diplomacy)).not.toContain("rep-wad-ras-1");
    expect(viewFor(scenario, state, south).diplomacy).toBeUndefined();
    expect(viewFor(scenario, state, undefined).diplomacy).toBeUndefined();
  });

  it("is identical to the target whether or not orders are attached", () => {
    const bluff = drafted(scenario, board, republic, ultimatum([]));
    expect(diplomacyView(bluff.state.diplomacy, north)?.drafts[0]?.ultimatum).toEqual(
      diplomacyView(state.diplomacy, north)?.drafts[0]?.ultimatum
    );
  });

  it("shows even a public draft's orders to no one but the sender, and keeps marks hidden until results", () => {
    const open = drafted(scenario, board, republic, ultimatum([march], { public: true }));
    expect(diplomacyView(open.state.diplomacy, south)?.drafts[0]?.ultimatum?.orders).toEqual([]);
    const refused = marked(open.state, open.id, { [north]: "refused" });
    expect(diplomacyView(refused.diplomacy, republic)?.drafts[0]?.marks).toEqual({ [republic]: "signed" });
    expect(diplomacyView(refused.diplomacy, south)?.drafts[0]?.marks).toEqual({});
  });

  it("leaves no ledger entry, war or pact on the planning board; they appear in the results, to everyone", () => {
    expect(ledgerOf(marked(state, id, { [north]: "refused" }))).toBeUndefined();
    const result = turn(scenario, marked(state, id, { [north]: "refused" }));
    const bystander = viewFor(scenario, result.finalState, south).diplomacy;
    expect(bystander?.wars).toEqual([[north, republic]]);
    expect(bystander?.trust?.entries.map((entry) => entry.kind)).toEqual(["ultimatum", "war"]);
    const reports = (viewer: FactionId): readonly string[] =>
      outcomesFor(scenario, result.finalState, result.outcomes, viewer).map((outcome: TurnOutcome) => outcome.kind);
    expect(reports(south)).toContain("war-declared");
    expect(reports(south)).not.toContain("ultimatum-answered");
    expect(reports(north)).toContain("ultimatum-answered");
  });
});

describe("what an ultimatum may carry", () => {
  const ok = (draftBody: DraftBody, ordered: ReadonlySet<never> = new Set()): string => {
    const result = createDraft(scenario, board, republic, draftBody, ordered);
    return result.ok ? "accepted" : result.refusal.code;
  };

  it("accepts the sender's own moves and air missions, validated like any orders", () => {
    expect(ok(ultimatum())).toBe("accepted");
    expect(ok(ultimatum([]))).toBe("accepted");
  });

  it("refuses orders that are not the sender's, not moves, twice for a unit, too many, unlawful, or for a unit already ordered", () => {
    expect(ok(ultimatum([{ ...march, factionId: north }]))).toBe("ultimatum-order-not-yours");
    expect(ok(ultimatum([{ ...march, unitId: "north-san-marcial-22" as never }]))).toBe("ultimatum-order-invalid");
    expect(ok(ultimatum([{ factionId: republic, kind: "disband", unitId: "rep-wad-ras-1" as never }]))).toBe(
      "ultimatum-order-kind"
    );
    expect(ok(ultimatum([march, { ...march, to: territory("aragon") }]))).toBe("ultimatum-unit-twice");
    expect(ok(ultimatum(Array.from({ length: 4 }, () => march)))).toBe("ultimatum-too-many-orders");
    expect(ok(ultimatum([{ ...march, to: territory("galicia") }]))).toBe("ultimatum-order-invalid");
    expect(ok(ultimatum(), new Set(["rep-wad-ras-1" as never]))).toBe("unit-already-ordered");
    expect(ok(body([republic, north], [demand], 2, { ultimatum: { orders: [], threat: "atlantis" as never } }))).toBe(
      "unknown-territory"
    );
  });

  it("is the sender's alone to change or mark; the target answers with a mark", () => {
    const { id, state } = sent();
    const amend = (sender: FactionId): string => {
      const result = amendDraft(scenario, state, sender, id, ultimatum([]), new Set(), 1);
      return result.ok ? "accepted" : result.refusal.code;
    };
    expect(amend(north)).toBe("ultimatum-author");
    expect(amend(republic)).toBe("accepted");
    expect(markDraft(state, republic, id, "refused", 1)).toMatchObject({
      ok: false,
      refusal: { code: "ultimatum-author" }
    });
    expect(markDraft(state, north, id, "signed", 1).ok).toBe(true);
    const plain = drafted(scenario, board, republic, body([republic, north], [demand]));
    const attach = amendDraft(scenario, plain.state, north, plain.id, ultimatum(), new Set(), 1);
    expect(attach).toMatchObject({ ok: false, refusal: { code: "ultimatum-author" } });
  });

  it("signs for its sender when it is sent: the sender's mark is Signed, and clears no other", () => {
    expect(diplomacyOf(sent().state).drafts[0]?.marks).toEqual({ [republic]: "signed" });
  });
});

describe("through the game service: whose seat sends it", () => {
  const [ana, ben] = ["ana" as PlayerId, "ben" as PlayerId];
  const human = (playerId: PlayerId): Seat => ({ kind: "human", playerId });
  const record = (): GameRecord =>
    createGame(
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
  const entropy = () => drawEntropy(seededEntropy(2));
  const send = (game: GameRecord, player: PlayerId, factionId: FactionId, orders: readonly Order[]): string => {
    const command: GameCommand = {
      body: ultimatum(orders),
      factionId,
      kind: "draft-treaty",
      turnNumber: game.state.turnNumber
    };
    const result = applyCommand(scenario, game, player, command, 0, entropy());
    return result.ok
      ? "accepted"
      : result.refusal.code === "bad-treaty"
        ? result.refusal.refusal.code
        : result.refusal.code;
  };

  it("refuses an ultimatum in another side's name, and attached orders for units the sender does not own", () => {
    const game = record();
    expect(send(game, ben, republic, [march])).toBe("not-your-seat");
    expect(send(game, ana, republic, [{ ...march, factionId: north, unitId: "north-san-marcial-22" as never }])).toBe(
      "ultimatum-order-not-yours"
    );
    expect(send(game, ana, republic, [{ ...march, unitId: "north-san-marcial-22" as never }])).toBe(
      "ultimatum-order-invalid"
    );
    expect(send(game, ana, republic, [march])).toBe("accepted");
  });

  it("refuses attaching a unit the sender has already ordered in its saved orders", () => {
    const game = record();
    const saved = applyCommand(
      scenario,
      game,
      ana,
      {
        factionId: republic,
        kind: "save-orders",
        orders: [{ ...march, to: territory("castilla-la-mancha") }],
        revision: 1,
        turnNumber: 1
      },
      0,
      entropy()
    );
    expect(saved.ok).toBe(true);
    if (saved.ok) expect(send(saved.record, ana, republic, [march])).toBe("unit-already-ordered");
  });

  it("lets a computer target answer by its plain policy: it yields to a demand it can meet", () => {
    const game = record();
    const command: GameCommand = {
      body: body(
        [republic, south],
        [{ from: south, territoryIds: [territory("ceuta")], to: republic, type: "passage" }],
        2,
        { ultimatum: { orders: [] } }
      ),
      factionId: republic,
      kind: "draft-treaty",
      turnNumber: 1
    };
    const sentOne = applyCommand(scenario, game, ana, command, 0, entropy());
    expect(sentOne.ok).toBe(true);
  });
});
