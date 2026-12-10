import { describe, expect, it, vi } from "vitest";
import { legalMoves } from "../../main/ai/orders/move";
import type { FactionId, GameState, MoveOrder, Order } from "../../main/engine/types";
import { legalDestinations, validateMoveOrder } from "../../main/engine/validation";
import { applyCommand, computerOrders, createGame, drawEntropy } from "../../main/game/service";
import type { GameId, GameRecord, PlayerId, Seat } from "../../main/game/types";
import { seededEntropy } from "../../sim/entropy";
import { faction, spainWithAir } from "../support/support";

/** The orders the test slips into a computer seat's plan after its diplomacy, as a faulty planner would. */
const slipped = vi.hoisted(() => {
  const orders: Partial<Record<string, readonly unknown[]>> = {};
  return { orders };
});

vi.mock("../../main/ai/diplomacy", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../main/ai/diplomacy")>();
  return {
    ...actual,
    planDiplomacy: (...args: Parameters<typeof actual.planDiplomacy>) => {
      const planned = actual.planDiplomacy(...args);
      // The slipped order replaces whatever the seat had planned for that unit.
      const orders = Object.fromEntries(
        Object.entries(planned.orders).map(([id, own]) => {
          const extra = (slipped.orders[id] ?? []) as readonly Order[];
          const taken = new Set(extra.flatMap((order) => ("unitId" in order ? [order.unitId] : [])));
          return [id, [...(own ?? []).filter((order) => !("unitId" in order && taken.has(order.unitId))), ...extra]];
        })
      );
      return { ...planned, orders };
    }
  };
});

const scenario = ((base) => ({ ...base, victory: { ...base.victory, endTurn: 12 } }))(spainWithAir());
const [republic, north, south] = [faction("republic"), faction("north"), faction("south")];
const ana = "ana" as PlayerId;
const computer: Seat = { kind: "computer" };

function newGame(seats: Partial<Record<string, Seat>>): GameRecord {
  return createGame(
    scenario,
    {
      gameId: "g" as GameId,
      scenarioVersion: "v",
      seats: { [republic]: computer, [north]: computer, [south]: computer, ...seats } as GameRecord["seats"],
      timerMinutes: 0
    },
    0,
    seededEntropy(1)()
  );
}

/** An aircraft's march along a ground route into ground without its side's airfield: refused `move-needs-building`. */
function aircraftMarch(state: GameState, factionId: FactionId): MoveOrder {
  for (const unit of Object.values(state.units)) {
    if (unit.factionId !== factionId) continue;
    const move = legalMoves(scenario, state, unit).find((order) => {
      const verdict = validateMoveOrder(scenario, state, order);
      return !verdict.ok && verdict.refusal.code === "move-needs-building";
    });
    if (move !== undefined) return move;
  }
  throw new Error("No refused aircraft march.");
}

/** Legal one-step moves of the faction's units, one per unit. */
function goodMoves(state: GameState, factionId: FactionId, count: number): readonly MoveOrder[] {
  const found: MoveOrder[] = [];
  for (const unit of Object.values(state.units)) {
    if (unit.factionId !== factionId || found.length >= count) continue;
    const [to] = legalDestinations(scenario, state, factionId, [unit.id]);
    if (to !== undefined) found.push({ factionId, from: unit.territoryId, kind: "move", to, unitId: unit.id });
  }
  return found;
}

describe("a computer seat's refused orders", () => {
  const board = newGame({}).state;
  const bad = aircraftMarch(board, north);
  const good = goodMoves(board, north, 2).filter((order) => order.unitId !== bad.unitId);

  it("keeps a set the rules take as it is", () => {
    expect(good.length).toBeGreaterThan(0);
    const result = computerOrders(scenario, board, north, good);
    expect(result.orders).toBe(good);
    expect(result.dropped).toEqual([]);
  });

  it("drops one refused order among good ones, with its refusal, and keeps the rest in order", () => {
    const result = computerOrders(scenario, board, north, [good[0]!, bad, ...good.slice(1)]);
    expect(result.orders).toEqual(good);
    expect(result.dropped).toEqual([{ order: bad, refusal: { buildingId: "airfield", code: "move-needs-building" } }]);
  });

  it("drops every order when all are refused, and a second order for one unit", () => {
    const foreign = { ...good[0]!, factionId: republic };
    const result = computerOrders(scenario, board, north, [bad, foreign]);
    expect(result.orders).toEqual([]);
    expect(result.dropped.map((entry) => entry.refusal.code)).toEqual([
      "move-needs-building",
      "order-of-another-faction"
    ]);
    const twice = computerOrders(scenario, board, north, [good[0]!, good[0]!]);
    expect(twice.orders).toEqual([good[0]]);
    expect(twice.dropped.map((entry) => entry.refusal.code)).toEqual(["one-order-per-unit"]);
  });

  it("opens the turn when a computer plans a refused order, keeps the refusal with the turn, and resolves on", () => {
    slipped.orders = { [north]: [bad] };
    try {
      const record = newGame({ [republic]: { kind: "human", playerId: ana } });
      const saved = record.orders[north];
      expect(saved?.ended).toBe(true);
      expect(saved?.orders).not.toContainEqual(bad);
      expect(saved?.dropped).toEqual([
        { order: bad, refusal: { buildingId: "airfield", code: "move-needs-building" } }
      ]);
      expect(record.orders[south]?.dropped).toBeUndefined();
      // The person ends the turn: it resolves, its record keeps what was dropped, and the next turn opens.
      slipped.orders = {};
      const ended = applyCommand(
        scenario,
        record,
        ana,
        { factionId: republic, kind: "end-turn", orders: [], revision: 99, turnNumber: record.state.turnNumber },
        0,
        drawEntropy(seededEntropy(2))
      );
      expect(ended.ok).toBe(true);
      if (!ended.ok) return;
      expect(ended.record.state.turnNumber).toBe(record.state.turnNumber + 1);
      expect(ended.record.turns.at(-1)?.dropped).toEqual({ [north]: saved?.dropped });
      expect(ended.record.orders[north]?.dropped).toBeUndefined();
    } finally {
      slipped.orders = {};
    }
  });

  it("still refuses a person's submission with the same order", () => {
    const record = newGame({ [north]: { kind: "human", playerId: ana } });
    const result = applyCommand(
      scenario,
      record,
      ana,
      { factionId: north, kind: "save-orders", orders: [bad], revision: 1, turnNumber: record.state.turnNumber },
      0,
      drawEntropy(seededEntropy(2))
    );
    expect(result).toEqual({
      ok: false,
      refusal: { code: "bad-orders", refusal: { buildingId: "airfield", code: "move-needs-building" } }
    });
  });
});
