import { type Armies, armiesIn, compareIds, factionsOf } from "../board";
import type { FactionId, GameState, Scenario, StandingRole, TerritoryId } from "../types";
import type { PendingBattle } from "./battle";
import { standingHolder } from "./front";

/** The fixed sides of each contested territory's standing battle (item 23). */
export type StandingRoles = Readonly<Record<TerritoryId, StandingRole>>;

/** An assault or entry battle fought this turn: who attacked whom, and where. */
export interface RoleBattle {
  readonly attackerFactionId: FactionId;
  readonly defenderFactionIds: readonly FactionId[];
  readonly territoryId: TerritoryId;
}

/**
 * Item 23: the roles on turn 1. A territory contested at the start names its attacker in the
 * scenario; the defender is the other side, or with three or more the holder of its capital
 * sub-territory (else the first other side in id order), and any others attack too.
 */
export function initialStandingRoles(scenario: Scenario): StandingRoles {
  const roles: Record<TerritoryId, StandingRole> = {};
  for (const territory of scenario.territories) {
    const control = territory.initialControl;
    const attacker = territory.startAttackerFactionId;
    if (control.kind !== "contested" || attacker === undefined) continue;
    const others = control.factionIds.filter((id) => id !== attacker);
    const capital = territory.capitalSubTerritoryId === undefined ? undefined : scenario.index.subTerritories.get(territory.capitalSubTerritoryId)?.startHolder;
    const defender = capital !== undefined && others.includes(capital) ? capital : [...others].sort(compareIds)[0];
    if (defender === undefined) continue;
    roles[territory.id] = withExtras(attacker, defender, others.filter((id) => id !== defender));
  }
  return roles;
}

/** The assault and entry battles of the territory step, as the roles read them. */
export function roleBattles(battles: readonly PendingBattle[]): readonly RoleBattle[] {
  return battles.map(({ battle, site }) => ({
    attackerFactionId: battle.engagement.attackerFactionId,
    defenderFactionIds: battle.engagement.context.defenderFactionIds,
    territoryId: site.territoryId
  }));
}

/**
 * Item 23: the roles once this turn's moves and battles have settled. Only territories where two
 * or more sides have units keep roles. A kept defender stays the defender, and the attackers stay
 * attackers, whatever they lost; a side that assaulted the territory this turn and stayed joins
 * them as a further attacker. Where the defender is gone, an assault this turn sets the roles
 * afresh: the side that came in attacks, the side it attacked defends. Where nothing says who
 * defends (a contest no assault made), the capital holder, else the first side in id order that
 * was not attacking there, defends.
 */
export function settleStandingRoles(
  scenario: Scenario,
  start: GameState,
  armies: Armies,
  previous: StandingRoles | undefined,
  battles: readonly RoleBattle[]
): StandingRoles {
  const roles: Record<TerritoryId, StandingRole> = {};
  const territoryIds = [...new Set(Object.values(armies).map((unit) => unit.territoryId))].sort(compareIds);
  for (const territoryId of territoryIds) {
    const present = factionsOf(armiesIn(armies, territoryId));
    if (present.length < 2) continue;
    const here = (factionIds: readonly FactionId[]) => factionIds.filter((id) => present.includes(id));
    const prior = previous?.[territoryId];
    const attacked = battles.filter((battle) => battle.territoryId === territoryId);
    const newcomers = attacked.map((battle) => battle.attackerFactionId);
    const priorAttackers = prior === undefined ? [] : [prior.attacker, ...(prior.extraAttackers ?? [])];
    const defender = (prior !== undefined && present.includes(prior.defender) ? prior.defender : undefined)
      ?? pickDefender(scenario, start, territoryId, here(attacked.flatMap((battle) => battle.defenderFactionIds)).filter((id) => !newcomers.includes(id)))
      ?? pickDefender(scenario, start, territoryId, present.filter((id) => !priorAttackers.includes(id) && !newcomers.includes(id)))
      ?? pickDefender(scenario, start, territoryId, present);
    const attackers = [...new Set(here([...priorAttackers, ...newcomers, ...present]))].filter((id) => id !== defender);
    const [attacker, ...extras] = attackers;
    if (defender === undefined || attacker === undefined) continue;
    roles[territoryId] = withExtras(attacker, defender, extras);
  }
  return roles;
}

/** The capital holder among `candidates`, else the first in id order. */
function pickDefender(scenario: Scenario, start: GameState, territoryId: TerritoryId, candidates: readonly FactionId[]): FactionId | undefined {
  const sorted = [...new Set(candidates)].sort(compareIds);
  return sorted.length < 2 ? sorted[0] : standingHolder(scenario, start, territoryId, sorted) ?? sorted[0];
}

function withExtras(attacker: FactionId, defender: FactionId, extras: readonly FactionId[]): StandingRole {
  return extras.length === 0 ? { attacker, defender } : { attacker, defender, extraAttackers: extras };
}

/**
 * Item 23: the roles a territory's standing battle will be fought with next, read from a state
 * (its stored roles, else the roles `settleStandingRoles` would give it with no assault).
 */
export function standingRoleAt(scenario: Scenario, state: GameState, territoryId: TerritoryId): StandingRole | undefined {
  const here: Armies = Object.fromEntries(armiesIn(state.units, territoryId).map((unit) => [unit.id, unit]));
  return settleStandingRoles(scenario, state, here, state.standingRoles, [])[territoryId];
}

/** The value without its `standingRoles`, so roles cleared this turn are dropped rather than left as an empty record. */
export function withoutRoles<Value extends { readonly standingRoles?: unknown }>(value: Value): Omit<Value, "standingRoles"> {
  return Object.fromEntries(Object.entries(value).filter(([key]) => key !== "standingRoles")) as Omit<Value, "standingRoles">;
}
