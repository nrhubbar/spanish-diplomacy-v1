import { onGroundBoard } from "./units/lookup";
import { type Armies, compareIds, placeAt, removeArmies, replaceArmies, requireArmy } from "./board";
import { hookedRetreatAllowed } from "./hooks";
import { hasMilitaryAccess, isGuest, type SidesBoard } from "./d20/sides";
import { neighborsOf, requireUnitState } from "./lookup";
import type { FactionId, GameState, MoveOrder, Scenario, TerritoryId, UnitId, UnitState } from "./types";

/** Which outcome reports what became of a leaving army: a battle, by index, or its own move. */
export type ReportTo =
  | { readonly battleIndex: number }
  /** An entry tie: the move bounced without a battle against these factions. */
  | { readonly opposingFactionIds: readonly FactionId[]; readonly order: MoveOrder };

/**
 * An army that must leave where it stands once the battles are over. `return` armies are
 * back at their origin (`from`) and fall back only if another faction took it; `retreat` armies
 * must leave the battle territory `from`.
 */
export interface Leaving {
  readonly from: TerritoryId;
  readonly kind: "return" | "retreat";
  readonly report: ReportTo;
  readonly unitId: UnitId;
}

/** What became of a leaving army. */
export type Settled =
  | { readonly kind: "home"; readonly leaving: Leaving }
  | { readonly kind: "retreated"; readonly leaving: Leaving; readonly takenBy?: FactionId; readonly to: TerritoryId }
  /** `men`: the army's men when it surrendered, after any battle losses. */
  | { readonly kind: "surrendered"; readonly leaving: Leaving; readonly men: number; readonly takenBy?: FactionId };

export interface Departures {
  readonly armies: Armies;
  readonly settled: readonly Settled[];
}

/**
 * Returning armies stay home unless an army of another faction entered their origin
 * this turn and stands there. Every army that must go retreats to the adjacent territory its
 * faction controlled at the start of the turn where no army of another faction stands, choosing
 * the one holding the most armies of its faction (ties: scenario order). Every choice is made
 * against the same snapshot, before any retreat, so armies of one faction leaving one territory
 * go together and the order never matters. With nowhere to go, the army surrenders.
 */
export function settleDepartures(
  scenario: Scenario,
  start: GameState,
  armies: Armies,
  leaving: readonly Leaving[],
  board: SidesBoard = start
): Departures {
  const retreating = new Set(leaving.filter((entry) => entry.kind === "retreat").map((entry) => entry.unitId));
  const takers = new Map(
    leaving.flatMap((entry): [UnitId, FactionId][] => {
      const taker = entry.kind === "return" ? takerOf(scenario, start, armies, entry, retreating, board) : undefined;
      return taker === undefined ? [] : [[entry.unitId, taker]];
    })
  );
  const going = new Set([...retreating, ...takers.keys()]);
  const staying = Object.values(armies).filter((unit) => !going.has(unit.id));

  const settled = leaving.map((entry): Settled => {
    const takenBy = takers.get(entry.unitId);
    if (!going.has(entry.unitId)) {
      return { kind: "home", leaving: entry };
    }
    const unit = requireArmy(armies, entry.unitId);
    const to = retreatDestination(scenario, start, staying, unit.factionId, entry.from, unit.id, board);
    const taken = takenBy === undefined ? {} : { takenBy };
    return to === undefined
      ? { kind: "surrendered", leaving: entry, men: unit.strength, ...taken }
      : { kind: "retreated", leaving: entry, to, ...taken };
  });

  const moved: UnitState[] = [];
  const surrendered: UnitId[] = [];
  for (const entry of settled) {
    if (entry.kind === "retreated") {
      moved.push(placeAt(requireArmy(armies, entry.leaving.unitId), entry.to));
    } else if (entry.kind === "surrendered") {
      surrendered.push(entry.leaving.unitId);
    }
  }
  return { armies: removeArmies(replaceArmies(armies, moved), surrendered), settled };
}

/** The faction that took a returning army's origin: one of its armies entered it this turn and stands there. */
function takerOf(
  scenario: Scenario,
  start: GameState,
  armies: Armies,
  entry: Leaving,
  retreating: ReadonlySet<UnitId>,
  board: SidesBoard
): FactionId | undefined {
  const unit = requireArmy(armies, entry.unitId);
  const entered = Object.values(armies).filter(
    (other) =>
      other.territoryId === entry.from &&
      onGroundBoard(scenario, start.raised, other.id) &&
      other.factionId !== unit.factionId &&
      !retreating.has(other.id) &&
      requireUnitState(start, other.id).territoryId !== entry.from &&
      // A guest (Military Access from the side holding the place) takes nothing.
      !isGuest(scenario, board, other)
  );
  return entered.map((other) => other.factionId).sort(compareIds)[0];
}

export function retreatDestination(
  scenario: Scenario,
  start: GameState,
  staying: readonly UnitState[],
  factionId: FactionId,
  from: TerritoryId,
  /** The army retreating, whose pocket the path leaves from; without one, any of the side's ground. */
  unitId?: UnitId,
  /** The turn's board for Military Access: this turn's treaties and crises (`draftBoard`). */
  board: SidesBoard = start
): TerritoryId | undefined {
  // Its own ground first; else ground whose holder grants it Military Access there, where it stands as a guest.
  const welcome = (id: TerritoryId): "own" | "host" | undefined => {
    const control = start.control[id];
    if (control?.kind !== "controlled") return undefined;
    if (control.factionId === factionId) return "own";
    return hasMilitaryAccess(board, control.factionId, factionId, id) ? "host" : undefined;
  };
  const candidates = neighborsOf(scenario, from)
    .map((neighbor) => neighbor.territoryId)
    .filter((id) => {
      const kind = welcome(id);
      return (
        kind !== undefined &&
        !staying.some(
          (unit) =>
            unit.territoryId === id &&
            unit.factionId !== factionId &&
            onGroundBoard(scenario, start.raised, unit.id) &&
            !isGuest(scenario, board, unit) &&
            !(kind === "host" && unit.factionId === (start.control[id] as { readonly factionId: FactionId }).factionId)
        ) &&
        // A module may require a path (out of the army's own pocket).
        hookedRetreatAllowed({
          factionId,
          from,
          scenario,
          state: start,
          to: id,
          ...(unitId === undefined ? {} : { unitId })
        })
      );
    })
    .map((id) => ({
      friends: staying.filter((unit) => unit.territoryId === id && onGroundBoard(scenario, start.raised, unit.id))
        .length,
      host: welcome(id) === "host" ? 1 : 0,
      id,
      rank: scenario.territories.findIndex((territory) => territory.id === id)
    }))
    .sort((left, right) => left.host - right.host || right.friends - left.friends || left.rank - right.rank);
  return candidates[0]?.id;
}
