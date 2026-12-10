import { onGroundBoard } from "../units/lookup";
import type { NonEmptyArray } from "../objects";
import { compareIds } from "../board";
import { atWar } from "../diplomacy/trust";
import { holdsWhole } from "../partition/holders";
import type { Crisis, FactionId, GameState, Scenario, TerritoryId, UnitState } from "../types";

/**
 * Battles with several sides (the rule of 4 December 2026). The attacking sides of one battle are grouped: two sides are in one group unless
 * they are formally at war. A group of several sides is a combined operation, one attacker whose
 * attack is the sum. With two or more groups the defence is split across them in proportion to
 * their attack, rounded up (in the defender's favour, as the odds are), and each group rolls
 * against its share. Military Access (the Passage clause) lets the grantee's armies stand in ground
 * the grantor holds as guests: no battle and no contest.
 */

/** The board the rule reads: who holds what, and the treaties and wars. */
export type SidesBoard = Pick<GameState, "control" | "diplomacy" | "subTerritories" | "turnNumber"> & {
  /** While a turn resolves: the side each battle with several sides left holding its place, before control is recorded. */
  readonly heldThisTurn?: Readonly<Partial<Record<TerritoryId, FactionId>>>;
};

/**
 * Whether two sides count as at war. In a scenario without diplomacy every pair does: there is no
 * treaty to make two sides partners, so they never combine (and no crisis can start).
 */
export function hostile(scenario: Scenario, board: Pick<GameState, "diplomacy">, a: FactionId, b: FactionId): boolean {
  if (a === b) return false;
  if (scenario.diplomacy === undefined) return true;
  return atWar(board.diplomacy ?? {}, a, b);
}

/** One attacking side and the attack it brings. */
export interface SideAttack {
  readonly attack: number;
  readonly factionId: FactionId;
}

/** A group of attacking sides: the lead (most attack brought) first. */
export interface SideGroup {
  readonly attack: number;
  /** Strongest first: the first side leads the group. */
  readonly sides: NonEmptyArray<SideAttack>;
}

/** The order sides are taken in: the most attack first, then id order. */
const strongestFirst = (left: SideAttack, right: SideAttack): number =>
  right.attack - left.attack || compareIds(left.factionId, right.factionId);

/**
 * Groups the attacking sides. "Not at war" is not transitive (A and B at peace, B and C at peace,
 * A and C at war), so the groups are drawn greedily: each side, the most attack first (then id
 * order), joins the first group none of whose sides it is at war with, else starts a new one. No
 * group ever holds two sides at war. Groups come out in the order they were started, which is
 * the order they roll in: the strongest side's group first.
 */
export function groupSides(
  sides: readonly SideAttack[],
  atWarWith: (a: FactionId, b: FactionId) => boolean
): readonly SideGroup[] {
  const groups: [SideAttack, ...SideAttack[]][] = [];
  for (const side of [...sides].sort(strongestFirst)) {
    const home = groups.find((group) => group.every((member) => !atWarWith(member.factionId, side.factionId)));
    if (home === undefined) groups.push([side]);
    else home.push(side);
  }
  return groups.map((group) => ({ attack: group.reduce((sum, side) => sum + side.attack, 0), sides: group }));
}

/**
 * The defence each group faces: the whole defence with one group; with several, the defence
 * times the group's share of the total attack, rounded up in the defender's favour. A group with
 * no attack (every side in it can bring nothing) faces the whole defence.
 */
export function splitDefence(defence: number, attacks: readonly number[]): readonly number[] {
  const total = attacks.reduce((sum, attack) => sum + attack, 0);
  if (attacks.length < 2 || total <= 0) return attacks.map(() => defence);
  return attacks.map((attack) => Math.ceil((defence * attack) / total));
}

/**
 * Military Access (the Passage clause): `grantor` lets `grantee` stand in `territoryId` as a guest.
 * Unlike marching through, standing counts from the turn the treaty is signed, so a crisis settled
 * by a treaty signed in the planning of its last turn is settled in that turn's resolution.
 */
export function hasMilitaryAccess(
  board: Pick<GameState, "diplomacy" | "turnNumber">,
  grantor: FactionId,
  grantee: FactionId,
  territoryId: TerritoryId
): boolean {
  if (grantor === grantee) return false;
  return (board.diplomacy?.treaties ?? []).some(
    (treaty) =>
      treaty.signedTurn <= board.turnNumber &&
      board.turnNumber <= treaty.endTurn &&
      treaty.clauses.some(
        (clause) =>
          clause.type === "passage" &&
          clause.from === grantor &&
          clause.to === grantee &&
          clause.territoryIds.includes(territoryId)
      )
  );
}

/**
 * Whether the Military Access `grantor` gives `grantee` at the place is known only to the two: every
 * clause in force that gives it is secret. Reports to other sides then say no more than that the
 * guest stands there, or that a crisis ended, never that access was the reason.
 */
export function secretAccess(
  board: Pick<GameState, "diplomacy" | "turnNumber">,
  grantor: FactionId,
  grantee: FactionId,
  territoryId: TerritoryId
): boolean {
  const giving = (board.diplomacy?.treaties ?? [])
    .filter((treaty) => treaty.signedTurn <= board.turnNumber && board.turnNumber <= treaty.endTurn)
    .flatMap((treaty) =>
      treaty.clauses.filter(
        (clause) =>
          clause.type === "passage" &&
          clause.from === grantor &&
          clause.to === grantee &&
          clause.territoryIds.includes(territoryId)
      )
    );
  return giving.length > 0 && giving.every((clause) => clause.secret === true);
}

/** The side holding a territory whole, among `factionIds` (each side is tried in turn). */
export function wholeHolder(
  scenario: Scenario,
  board: SidesBoard,
  territoryId: TerritoryId,
  factionIds: readonly FactionId[]
): FactionId | undefined {
  return factionIds.find((id) => holdsWhole(scenario, board, territoryId, id));
}

/** The side that hosts `factionId` in `territoryId`: it holds the place whole and grants it Military Access there. */
export function hostOf(
  scenario: Scenario,
  board: SidesBoard,
  factionId: FactionId,
  territoryId: TerritoryId
): FactionId | undefined {
  const grantors = (board.diplomacy?.treaties ?? []).flatMap((treaty) =>
    treaty.clauses.flatMap((clause) =>
      clause.type === "passage" && clause.to === factionId && clause.territoryIds.includes(territoryId)
        ? [clause.from]
        : []
    )
  );
  if (grantors.length === 0) return undefined;
  return [...new Set(grantors)]
    .sort(compareIds)
    .find(
      (grantor) =>
        holdsWhole(scenario, board, territoryId, grantor) && hasMilitaryAccess(board, grantor, factionId, territoryId)
    );
}

/** Whether a unit stands where it is as a guest: another side holds the place whole and grants its side Military Access there. */
export function isGuest(
  scenario: Scenario,
  board: SidesBoard,
  unit: Pick<UnitState, "factionId" | "territoryId">
): boolean {
  return hostOf(scenario, board, unit.factionId, unit.territoryId) !== undefined;
}

/**
 * The sides at a place that stand there as guests: a side whose host holds the place whole and
 * grants it Military Access there, or a side another side present grants Military Access there
 * (and not the other way round), or a side this turn's holder (`heldThisTurn`) grants access there:
 * these find the guests of a side that took the place this turn, before its holding is recorded.
 */
export function guestSidesAt(
  scenario: Scenario,
  board: SidesBoard,
  territoryId: TerritoryId,
  present: readonly FactionId[]
): ReadonlySet<FactionId> {
  // In a crisis the holder holds the place: the side that came in disputes it, but takes nothing while it runs.
  const disputing = crisesOf(board)
    .filter((crisis) => crisis.territoryId === territoryId && present.includes(crisis.holder))
    .map((crisis) => crisis.other);
  if ((board.diplomacy?.treaties.length ?? 0) === 0) return new Set(disputing);
  const granted = (from: FactionId, to: FactionId): boolean => hasMilitaryAccess(board, from, to, territoryId);
  // This turn's battle names the holder first: with access both ways, the treaties alone cannot say who hosts whom.
  const held = board.heldThisTurn?.[territoryId];
  const heldHere = held !== undefined && present.includes(held) ? held : undefined;
  return new Set(
    present.filter(
      (side) =>
        side !== heldHere &&
        (disputing.includes(side) ||
          (heldHere !== undefined && granted(heldHere, side)) ||
          hostOf(scenario, board, side, territoryId) !== undefined ||
          present.some((other) => other !== side && granted(other, side) && !granted(side, other)))
    )
  );
}

/**
 * The ground armies that hold or contest ground: every army on the ground board that is not a
 * guest, nor the side that came in during a crisis (`guestSidesAt`). Guests never make a place contested, never take it, and never keep a
 * side from being alone there.
 */
export function hostileGround<Unit extends UnitState>(
  scenario: Scenario,
  board: SidesBoard & Pick<GameState, "raised">,
  units: readonly Unit[]
): readonly Unit[] {
  const ground = units.filter((unit) => onGroundBoard(scenario, board.raised, unit.id));
  if ((board.diplomacy?.treaties.length ?? 0) === 0 && crisesOf(board).length === 0) return ground;
  const places = new Map<TerritoryId, FactionId[]>();
  for (const unit of ground)
    places.set(unit.territoryId, [...new Set([...(places.get(unit.territoryId) ?? []), unit.factionId])]);
  const guests = new Map(
    [...places].map(([territoryId, present]) => [territoryId, guestSidesAt(scenario, board, territoryId, present)])
  );
  return ground.filter((unit) => guests.get(unit.territoryId)?.has(unit.factionId) !== true);
}

/** The crises still open, and whether a pair is in one at a place. */
export function crisesOf(board: Pick<GameState, "diplomacy">): readonly Crisis[] {
  return board.diplomacy?.crises ?? [];
}

export function inCrisis(
  board: Pick<GameState, "diplomacy">,
  territoryId: TerritoryId,
  a: FactionId,
  b: FactionId
): Crisis | undefined {
  return crisesOf(board).find(
    (crisis) =>
      crisis.territoryId === territoryId &&
      ((crisis.holder === a && crisis.other === b) || (crisis.holder === b && crisis.other === a))
  );
}
