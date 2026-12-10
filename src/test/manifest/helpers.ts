import { initialGameState, resolveTurn } from "../../main/engine/resolution";
import { entropyRolls } from "../../main/engine/rolls";
import type {
  FactionId,
  GameState,
  ItemId,
  ManifestOrder,
  Order,
  PlayerSubmission,
  Resources,
  Scenario,
  TurnOutcome,
  TurnResolutionResult
} from "../../main/engine/types";
import { validateOrder } from "../../main/engine/validation";
import { load } from "./fixture";

export const scenario: Scenario = load();
export const red = "red" as FactionId;
export const blue = "blue" as FactionId;
export const item = (id: string): ItemId => id as ItemId;
export const start = (): GameState => initialGameState(scenario);

export const manifest = (factionId: FactionId, itemId: string, slot = 0): ManifestOrder => ({
  factionId,
  itemId: item(itemId),
  kind: "manifest",
  slot
});
export const stock = (state: GameState, factionId: FactionId, amounts: Resources): GameState => ({
  ...state,
  treasuries: { ...state.treasuries, [factionId]: amounts }
});

export function submissions(orders: readonly Order[]): readonly PlayerSubmission[] {
  return scenario.factions.map((faction) => ({
    factionId: faction.id,
    orders: orders.filter((order) => order.factionId === faction.id)
  }));
}

/** One turn from `state`, with fixed entropy bytes (all `byte`). */
export function turn(state: GameState, orders: readonly Order[] = [], byte = 7): TurnResolutionResult {
  return resolveTurn(scenario, state, submissions(orders), entropyRolls(new Uint8Array(32).fill(byte)));
}

/** Turns in a row, each with its orders by index; returns every result. */
export function turns(
  state: GameState,
  plan: readonly (readonly Order[])[],
  byte = 7
): readonly TurnResolutionResult[] {
  const results: TurnResolutionResult[] = [];
  let current = state;
  for (const orders of plan) {
    const result = turn(current, orders, byte);
    results.push(result);
    current = { ...result.finalState, turnNumber: current.turnNumber + 1 };
  }
  return results;
}

export const kinds = (outcomes: readonly TurnOutcome[]): readonly string[] => outcomes.map((outcome) => outcome.kind);
export const verdict = (state: GameState, order: Order) => validateOrder(scenario, state, order);
export const refusalCode = (state: GameState, order: Order): string | undefined => {
  const result = verdict(state, order);
  return result.ok ? undefined : result.refusal.code;
};

/** A record with one more entry, for the branded-id maps tests write by hand. */
export const put = <R extends object>(record: R, key: string, value: unknown): R => ({ ...record, [key]: value });
export const res = (amounts: Record<string, number>): Resources => amounts;
