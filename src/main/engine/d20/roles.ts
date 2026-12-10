import { requireSubTerritory } from "../lookup";
import { findTypeOfUnit } from "../units/lookup";
import { type Armies, armiesIn, compareIds, factionsOf } from "../board";
import type { FactionId, GameState, Scenario, StandingRole, TerritoryId, UnitState } from "../types";
import type { PendingBattle } from "./battle";
import { standingHolder } from "./front";
import { canFight } from "../units/fighting";
import { hostileGround } from "./sides";

/** The fixed sides of each contested territory's standing battle. */
export type StandingRoles = Readonly<Record<TerritoryId, StandingRole>>;

/** An assault or entry battle fought this turn: who attacked whom, and where. */
export interface RoleBattle {
  readonly attackerFactionId: FactionId;
  /** A combined operation's other sides: they attacked too. */
  readonly combined?: readonly FactionId[];
  readonly defenderFactionIds: readonly FactionId[];
  /** The side the battle left holding the place, if it took it. */
  readonly holder?: FactionId;
  readonly territoryId: TerritoryId;
}

/**
 * The roles on turn 1. A territory contested at the start names its attacker in the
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
    const capital =
      territory.capitalSubTerritoryId === undefined
        ? undefined
        : requireSubTerritory(scenario, territory.capitalSubTerritoryId).startHolder;
    const defender = capital !== undefined && others.includes(capital) ? capital : [...others].sort(compareIds)[0];
    if (defender === undefined) continue;
    roles[territory.id] = withExtras(
      attacker,
      defender,
      others.filter((id) => id !== defender)
    );
  }
  return roles;
}

/** The assault and entry battles of the territory step, as the roles read them. */
export function roleBattles(battles: readonly PendingBattle[]): readonly RoleBattle[] {
  return battles.map(({ battle, site }) => ({
    attackerFactionId: battle.engagement.attackerFactionId,
    ...(battle.engagement.combined === undefined ? {} : { combined: battle.engagement.combined }),
    defenderFactionIds: battle.engagement.context.defenderFactionIds,
    ...(site.occupation.kind === "taken" ? { holder: site.occupation.factionId } : {}),
    territoryId: site.territoryId
  }));
}

/**
 * The roles once this turn's moves and battles have settled. Only territories where two
 * or more sides have ground units (never aircraft) keep roles. A kept defender stays the defender, and the attackers stay
 * attackers, whatever they lost; a side that assaulted the territory this turn and stayed joins
 * them as a further attacker. Where the defender is gone, an assault this turn sets the roles
 * afresh: the side that came in attacks, the side it attacked defends. Where nothing says who
 * defends (a contest no assault made), the capital holder, else the first side in id order that
 * was not attacking there, defends.
 *
 * An attacker whose units are all demoralized keeps its role (it fights no battle that
 * turn). But a side with no unit of a type able to attack (only generals, trucks, anti-air, or
 * artillery, judged on type, never on morale) cannot hold or keep the attacker role: the attackers
 * that can attack come first (an extra attacker is promoted); with none, a defender that can
 * attack becomes the attacker and the old attackers defend, from that turn; where neither side can
 * attack, the roles stay and no battle is fought.
 *
 * Battles with several sides: where this turn's battle left a side holding the place and the old
 * defender is gone, the holder defends, and every other side that stayed (a winner at war with
 * it, or a partner in a crisis with it) attacks. Guests (Military Access from the holder) are no
 * side: a holder and its guests alone keep no roles. `board` gives the treaties as they stand this
 * turn; absent, the start's.
 */
export function settleStandingRoles(
  scenario: Scenario,
  start: GameState,
  armies: Armies,
  previous: StandingRoles | undefined,
  battles: readonly RoleBattle[],
  board: GameState = start
): StandingRoles {
  const roles: Record<TerritoryId, StandingRole> = {};
  // Aircraft hold and contest no ground, so they make no sides and no roles; guests make none either.
  const ground = hostileGround(scenario, { ...board, raised: start.raised }, Object.values(armies));
  const territoryIds = [...new Set(ground.map((unit) => unit.territoryId))].sort(compareIds);
  for (const territoryId of territoryIds) {
    const present = factionsOf(ground.filter((unit) => unit.territoryId === territoryId));
    if (present.length < 2) continue;
    const able = (id: FactionId): boolean =>
      ground.some(
        (unit) => unit.territoryId === territoryId && unit.factionId === id && canAttack(scenario, start, unit)
      );
    const here = (factionIds: readonly FactionId[]) => factionIds.filter((id) => present.includes(id));
    const prior = previous?.[territoryId];
    const attacked = battles.filter((battle) => battle.territoryId === territoryId);
    const newcomers = attacked.flatMap((battle) => battle.combined ?? [battle.attackerFactionId]);
    const priorAttackers = prior === undefined ? [] : [prior.attacker, ...(prior.extraAttackers ?? [])];
    const holder = here(attacked.flatMap((battle) => (battle.holder === undefined ? [] : [battle.holder])))[0];
    const defender =
      (prior !== undefined && present.includes(prior.defender) ? prior.defender : undefined) ??
      holder ??
      pickDefender(
        scenario,
        start,
        territoryId,
        here(attacked.flatMap((battle) => battle.defenderFactionIds)).filter((id) => !newcomers.includes(id))
      ) ??
      pickDefender(
        scenario,
        start,
        territoryId,
        present.filter((id) => !priorAttackers.includes(id) && !newcomers.includes(id))
      ) ??
      pickDefender(scenario, start, territoryId, present);
    const attackers = [...new Set(here([...priorAttackers, ...newcomers, ...present]))].filter((id) => id !== defender);
    if (defender === undefined || attackers[0] === undefined) continue;
    // A side with no unit of a type that can attack (generals, trucks, anti-air, artillery alone) cannot hold the attacker role.
    const ableSides = attackers.filter((id) => able(id));
    const [attacker, ...extras] = ableSides;
    if (attacker !== undefined) roles[territoryId] = withExtras(attacker, defender, extras);
    else if (able(defender)) roles[territoryId] = withExtras(defender, attackers[0], attackers.slice(1));
    else roles[territoryId] = withExtras(attackers[0], defender, attackers.slice(1));
  }
  return roles;
}

/** The capital holder among `candidates`, else the first in id order. */
function pickDefender(
  scenario: Scenario,
  start: GameState,
  territoryId: TerritoryId,
  candidates: readonly FactionId[]
): FactionId | undefined {
  const sorted = [...new Set(candidates)].sort(compareIds);
  return sorted.length < 2 ? sorted[0] : (standingHolder(scenario, start, territoryId, sorted) ?? sorted[0]);
}

function withExtras(attacker: FactionId, defender: FactionId, extras: readonly FactionId[]): StandingRole {
  return extras.length === 0 ? { attacker, defender } : { attacker, defender, extraAttackers: extras };
}

/**
 * The roles a territory's standing battle will be fought with next, read from a state
 * (its stored roles, else the roles `settleStandingRoles` would give it with no assault).
 */
export function standingRoleAt(
  scenario: Scenario,
  state: GameState,
  territoryId: TerritoryId
): StandingRole | undefined {
  const here: Armies = Object.fromEntries(armiesIn(state.units, territoryId).map((unit) => [unit.id, unit]));
  return settleStandingRoles(scenario, state, here, state.standingRoles, [], state)[territoryId];
}

/** The value without its `standingRoles`, so roles cleared this turn are dropped rather than left as an empty record. */
export function withoutRoles<Value extends { readonly standingRoles?: unknown }>(
  value: Value
): Omit<Value, "standingRoles"> {
  return Object.fromEntries(Object.entries(value).filter(([key]) => key !== "standingRoles")) as Omit<
    Value,
    "standingRoles"
  >;
}

/**
 * Whether a unit's type can attack as part of a force: it can fight and is not one that
 * cannot attack alone (artillery fights only beside others, so a side of it alone cannot attack).
 * Judged on type, never on morale. A unit of no known type counts as able, as elsewhere.
 */
function canAttack(scenario: Scenario, start: Pick<GameState, "raised">, unit: UnitState): boolean {
  const type = findTypeOfUnit(scenario, start.raised, unit.id);
  return (
    type === undefined ||
    (canFight(scenario, start.raised, unit.id) && !type.effects.some((effect) => effect.kind === "cannot-attack-alone"))
  );
}
