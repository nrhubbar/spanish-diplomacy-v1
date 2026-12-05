import type { BattleEstimate } from "../engine/d20/estimate";
import { battleOdds, type BattleOdds, oddsModifiers } from "../engine/d20/odds";
import { groupSides, hostile, type SideAttack } from "../engine/d20/sides";
import { neighborsOf } from "../engine/lookup";
import type { FactionId, GameState, Scenario, TerritoryId } from "../engine/types";
import { canFight } from "../engine/units/fighting";
import type { Assessment } from "./assessment";

/**
 * How a side's attack would fight when other sides attack the same place (the rule of battles
 * with several sides): alone, as one combined operation with the sides it is not at war with, or
 * split, facing only its group's share of the defence.
 */
export type JoinKind = "alone" | "combined" | "split";

/** Whether `factionId` attacking beside `others` would be combined with each, or split from it. */
export function joinsAs(scenario: Scenario, state: Pick<GameState, "diplomacy">, factionId: FactionId, others: readonly FactionId[]): JoinKind {
  const rest = others.filter((other) => other !== factionId);
  if (rest.length === 0) return "alone";
  return rest.some((other) => hostile(scenario, state, factionId, other)) ? "split" : "combined";
}

/** The forecast of an attack with other sides at the same place. */
export interface SidesForecast {
  /** The attack of the side's group: its own, plus its partners' in a combined operation. */
  readonly attack: number;
  /** The share of the defence its group faces. */
  readonly defence: number;
  readonly kind: JoinKind;
  readonly odds: BattleOdds;
}

/**
 * The engine's rule, read forward: the sides are grouped by war as the battle step groups them,
 * the defence is split in proportion to attack, rounded up, and the side's group rolls with the
 * summed attack against its share. The situational modifiers are the side's own estimate's; the
 * odds modifiers are read again for the new attack and defence. With no other side it is the
 * estimate itself.
 */
export function forecastSides(scenario: Scenario, state: Pick<GameState, "diplomacy">, factionId: FactionId, estimate: BattleEstimate, others: readonly SideAttack[]): SidesForecast {
  const rest = others.filter((other) => other.factionId !== factionId && other.attack > 0);
  if (rest.length === 0) return { attack: estimate.attack, defence: estimate.defence, kind: "alone", odds: estimate };
  const groups = groupSides([{ attack: estimate.attack, factionId }, ...rest], (a, b) => hostile(scenario, state, a, b));
  const index = groups.findIndex((group) => group.sides.some((side) => side.factionId === factionId));
  const group = groups[index] as (typeof groups)[number];
  const total = groups.reduce((sum, entry) => sum + entry.attack, 0);
  const defence = groups.length < 2 ? estimate.defence : Math.ceil((estimate.defence * group.attack) / total);
  const situational = estimate.modifiers.slice(0, estimate.modifiers.length - oddsModifiers(scenario.d20, estimate.attack, estimate.defence).length);
  const kind: JoinKind = groups.length > 1 ? "split" : "combined";
  return { attack: group.attack, defence, kind, odds: battleOdds(scenario.d20, group.attack, defence, situational) };
}

/**
 * The partners the side has promised to attack a place with this turn (a joint attack in force),
 * each with the attack of its units next to the place that can fight: what the side can count on
 * beside its own armies.
 */
export function jointPartners(scenario: Scenario, state: GameState, assessment: Assessment, factionId: FactionId, target: TerritoryId): readonly SideAttack[] {
  const turn = state.turnNumber;
  const partners = new Set((state.diplomacy?.treaties ?? [])
    .filter((treaty) => treaty.signedTurn < turn && turn <= treaty.endTurn)
    .flatMap((treaty) => treaty.clauses.flatMap((clause) => clause.type === "joint-attack" && clause.turn === turn && clause.territoryId === target && clause.attackers.includes(factionId)
      ? clause.attackers.filter((side) => side !== factionId)
      : [])));
  if (partners.size === 0) return [];
  const near = new Set(neighborsOf(scenario, target).map((neighbor) => neighbor.territoryId));
  return [...partners].sort().map((partner) => ({
    attack: Object.values(state.units)
      .filter((unit) => unit.factionId === partner && near.has(unit.territoryId) && canFight(scenario, state.raised, unit.id))
      .reduce((sum, unit) => sum + assessment.attackOf(unit), 0),
    factionId: partner
  }));
}
