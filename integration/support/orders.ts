import { codeOf, expectShape, type Player } from "./driver";
import { currentTurnReply, ordersReply, type Board, type Order } from "./schemas";

/**
 * Real orders from the API alone. The board tells where a seat's units are and who holds what, but
 * not which moves are legal (that is the scenario's map). So the suite asks the server: it saves
 * one trial move at a time and keeps the ones CreateOrders accepts. That is itself a check of
 * order validation on every turn (each refusal must be a `bad-orders` with a reason).
 */

export interface Found {
  /** Moves into a place the seat does not hold on its own (contested or someone else's). */
  readonly attacks: number;
  /** The orders now saved on the server for the seat. */
  readonly orders: readonly Order[];
  /** The revision the server now holds. */
  readonly revision: number;
  /** Trial moves sent, accepted and refused. */
  readonly trials: { readonly accepted: number; readonly refused: number };
}

/** Legal and illegal (unit, from, to) triples already learned in this process, so later turns start with what worked. */
const learned = new Map<string, boolean>();

const holdsAlone = (board: Board, factionId: string, territoryId: string): boolean => {
  const control = board.control[territoryId] as { factionId?: string; kind: string } | undefined;
  return control?.kind === "controlled" && control.factionId === factionId;
};

export interface FindOptions {
  /** Most moves to leave saved (default 3). */
  readonly moves?: number;
  /** Most trial saves per call (default 150). */
  readonly trials?: number;
}

export async function findOrders(
  player: Player,
  gameId: string,
  factionId: string,
  turnNumber: number,
  scenarioId: string,
  options: FindOptions = {}
): Promise<Found> {
  const turn = expectShape(await player.getTurn({ factionId, gameId, turnNumber }), currentTurnReply).turn;
  const board = turn.board;
  let revision = turn.orders?.revision ?? 0;
  const own = Object.values(board.units).filter((unit) => unit.factionId === factionId);
  const targets = Object.keys(board.control);
  // Attacks first: where this seat does not hold the ground alone.
  const ordered = [
    ...targets.filter((id) => !holdsAlone(board, factionId, id)),
    ...targets.filter((id) => holdsAlone(board, factionId, id))
  ];
  const wanted = options.moves ?? 3;
  const budget = options.trials ?? 150;
  const accepted: { attack: boolean; order: Order }[] = [];
  const spent = { accepted: 0, refused: 0 };
  const usedUnits = new Set<string>();

  const trial = async (order: Order): Promise<boolean> => {
    const key = `${scenarioId}|${order["unitId"] as string}|${order["from"] as string}>${order["to"] as string}`;
    const reply = await player.createOrders({ gameId, factionId, orders: [order], revision: revision + 1, turnNumber });
    if (reply.status === 200) {
      revision = expectShape(reply, ordersReply).orders.revision;
      learned.set(key, true);
      spent.accepted += 1;
      return true;
    }
    if (codeOf(reply) !== "bad-orders")
      throw new Error(
        `A trial move was refused with something other than bad-orders: HTTP ${String(reply.status)} ${JSON.stringify(reply.body)}`
      );
    learned.set(key, false);
    spent.refused += 1;
    return false;
  };

  for (const unit of own) {
    if (accepted.length >= wanted || spent.accepted + spent.refused >= budget) break;
    const from = unit.territoryId;
    const known = (to: string): boolean | undefined => learned.get(`${scenarioId}|${unit.id}|${from}>${to}`);
    const candidates = [
      ...ordered.filter((to) => known(to) === true),
      ...ordered.filter((to) => to !== from && known(to) === undefined)
    ];
    for (const to of candidates) {
      if (spent.accepted + spent.refused >= budget) break;
      const order: Order = { factionId, from, kind: "move", to, unitId: unit.id };
      if (await trial(order)) {
        accepted.push({ attack: !holdsAlone(board, factionId, to), order });
        usedUnits.add(unit.id);
        break;
      }
    }
  }

  // Leave all the found moves saved together (one trial left only the last one saved).
  let attacks = 0;
  let saved: readonly Order[] = [];
  if (accepted.length > 0) {
    const reply = await player.createOrders({
      gameId,
      factionId,
      orders: accepted.map((item) => item.order),
      revision: revision + 1,
      turnNumber
    });
    if (reply.status === 200) {
      const kept = expectShape(reply, ordersReply).orders;
      revision = kept.revision;
      saved = kept.orders;
      attacks = accepted.filter((item) => item.attack).length;
    } else {
      // Two moves that cannot stand together: keep the first alone.
      const first = accepted[0];
      const retry =
        first === undefined
          ? undefined
          : await player.createOrders({ gameId, factionId, orders: [first.order], revision: revision + 1, turnNumber });
      if (retry === undefined || retry.status !== 200)
        throw new Error(
          `Orders accepted one at a time were refused again: HTTP ${String(reply.status)} ${JSON.stringify(reply.body)}`
        );
      const kept = expectShape(retry, ordersReply).orders;
      revision = kept.revision;
      saved = kept.orders;
      attacks = first !== undefined && first.attack ? 1 : 0;
    }
  }
  return { attacks, orders: saved, revision, trials: spent };
}
