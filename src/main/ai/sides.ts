import type { BattleEstimate } from "../engine/d20/estimate";
import { battleOdds, type BattleOdds, oddsModifiers } from "../engine/d20/odds";
import { groupSides, hostile, type SideAttack } from "../engine/d20/sides";
import { neighborsOf } from "../engine/lookup";
import type { CombatModifier, FactionId, GameState, Scenario, TerritoryId } from "../engine/types";
import { canFight } from "../engine/units/fighting";
import type { Assessment } from "./assessment";

/**
 * How a side's attack would fight when other sides attack the same place (the rule of battles
 * with several sides): alone, as one combined operation with the sides it is not at war with, or
 * split, facing only its group's share of the defence.
 */
export type JoinKind = "alone" | "combined" | "split";

/** Whether `factionId` attacking beside `others` would be combined with each, or split from it. */
export function joinsAs(
  scenario: Scenario,
  state: Pick<GameState, "diplomacy">,
  factionId: FactionId,
  others: readonly FactionId[]
): JoinKind {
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
 * summed attack against its share. The situational modifiers are the side's own estimate's, with
 * one change for a combined operation: every member's Air Support counts toward the one roll, as in
 * the battle step, so the partners' planned support (`support`, when the planner knows it) is added
 * to its own, within the scenario's cap. Split, a partner's support flies for its own group only.
 * The odds modifiers are read again for the new attack and defence. With no other side it is the
 * estimate itself.
 */
export function forecastSides(
  scenario: Scenario,
  state: Pick<GameState, "diplomacy">,
  factionId: FactionId,
  estimate: BattleEstimate,
  others: readonly PartnerAttack[]
): SidesForecast {
  const rest = others.filter((other) => other.factionId !== factionId && other.attack > 0);
  if (rest.length === 0) return { attack: estimate.attack, defence: estimate.defence, kind: "alone", odds: estimate };
  const groups = groupSides([{ attack: estimate.attack, factionId }, ...rest], (a, b) =>
    hostile(scenario, state, a, b)
  );
  const index = groups.findIndex((group) => group.sides.some((side) => side.factionId === factionId));
  const group = groups[index] as (typeof groups)[number];
  const total = groups.reduce((sum, entry) => sum + entry.attack, 0);
  const defence = groups.length < 2 ? estimate.defence : Math.ceil((estimate.defence * group.attack) / total);
  const own = estimate.modifiers.slice(
    0,
    estimate.modifiers.length - oddsModifiers(scenario.d20, estimate.attack, estimate.defence).length
  );
  const partners = rest.filter((other) => group.sides.some((side) => side.factionId === other.factionId));
  const situational = withPartnerSupport(
    scenario,
    factionId,
    own,
    partners.reduce((sum, partner) => sum + (partner.support ?? 0), 0)
  );
  const kind: JoinKind = groups.length > 1 ? "split" : "combined";
  return { attack: group.attack, defence, kind, odds: battleOdds(scenario.d20, group.attack, defence, situational) };
}

/** A partner's attack, and the Air Support roll it plans over the place, when the planner knows it. */
export interface PartnerAttack extends SideAttack {
  readonly support?: number;
}

/** The attack's Air Support with its group's partners' added, within the scenario's cap. */
function withPartnerSupport(
  scenario: Scenario,
  factionId: FactionId,
  modifiers: readonly CombatModifier[],
  added: number
): readonly CombatModifier[] {
  if (added <= 0) return modifiers;
  const cap = scenario.air?.supportMax ?? Number.POSITIVE_INFINITY;
  const index = modifiers.findIndex((modifier) => modifier.kind === "air-support" && modifier.role === "attack");
  const current = index < 0 ? undefined : modifiers[index];
  const roll = Math.min(cap, (current?.roll ?? 0) + added);
  const support: CombatModifier =
    current === undefined
      ? { factionId, kind: "air-support", role: "attack", roll, unitIds: [] }
      : { ...current, roll };
  return index < 0 ? [...modifiers, support] : modifiers.map((modifier, at) => (at === index ? support : modifier));
}

/**
 * The partners the side has promised to attack a place with this turn (a joint attack in force),
 * each with the attack of its units next to the place that can fight: what the side can count on
 * beside its own armies.
 */
export function jointPartners(
  scenario: Scenario,
  state: GameState,
  assessment: Assessment,
  factionId: FactionId,
  target: TerritoryId
): readonly SideAttack[] {
  const turn = state.turnNumber;
  const partners = new Set(
    (state.diplomacy?.treaties ?? [])
      .filter((treaty) => treaty.signedTurn < turn && turn <= treaty.endTurn)
      .flatMap((treaty) =>
        treaty.clauses.flatMap((clause) =>
          clause.type === "joint-attack" &&
          clause.turn === turn &&
          clause.territoryId === target &&
          clause.attackers.includes(factionId)
            ? clause.attackers.filter((side) => side !== factionId)
            : []
        )
      )
  );
  if (partners.size === 0) return [];
  const near = new Set(neighborsOf(scenario, target).map((neighbor) => neighbor.territoryId));
  return [...partners].sort().map((partner) => ({
    attack: Object.values(state.units)
      .filter(
        (unit) => unit.factionId === partner && near.has(unit.territoryId) && canFight(scenario, state.raised, unit.id)
      )
      .reduce((sum, unit) => sum + assessment.attackOf(unit), 0),
    factionId: partner
  }));
}
