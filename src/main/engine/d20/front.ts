import { type Armies, type Combatant, combatantsOf, compareIds, factionsOf, inScenarioOrder, placeAt, removeArmies, replaceArmies, requireArmy } from "../board";
import type { BattleDice } from "../dice";
import { onGroundBoard } from "../air/pieces";
import { flightsAfter } from "../air/groundSupport";
import type { Leaving } from "../retreat";
import type { Crisis, DiplomacyState, FactionId, GameState, HolderReason, MoveOrder, Occupation, ReinforcementArrivedOutcome, Scenario, SuccessfulMoveOutcome, TerritoryId, UnitId, UnitState } from "../types";
import { type BattleInput, fight, type FoughtBattle, type PendingBattle, rollD20 } from "./battle";
import { fightingSurvivors } from "./grades";
import { fightingSide } from "./modifiers";
import { canFight, hasFighter } from "../units/fighting";
import { fightingValue, isGeneralUnit, typeOf } from "./rules";
import { groupSides, hostile, hostOf, isGuest, secretAccess, type SideAttack, type SideGroup, splitDefence, wholeHolder } from "./sides";
import { needsStory, type PendingStory, type PlannedEnding, settleHoldingGroup } from "./story";

/** The result of the territory-battle step (M17-M19). */
export interface FrontResolution {
  readonly armies: Armies;
  readonly arrivals: readonly (SuccessfulMoveOutcome | ReinforcementArrivedOutcome)[];
  readonly battles: readonly PendingBattle[];
  /** Crises its battles began. */
  readonly crises: readonly Crisis[];
  readonly leaving: readonly Leaving[];
  /** Its battles with several sides, to be told once the turn's retreats are known. */
  readonly stories: readonly PendingStory[];
}

/** What the territory-battle step reads (M17-M19). */
export interface Front extends BattleInput {
  readonly armies: Armies;
  readonly continuing: readonly MoveOrder[];
  readonly dice: BattleDice;
  /** The treaties and wars as they stand this turn, once the reveal signed the new treaties. Absent: the start's. */
  readonly diplomacy?: DiplomacyState | undefined;
  readonly firstIndex: number;
  readonly origins: ReadonlyMap<UnitId, TerritoryId>;
}

interface Site {
  readonly attackers: readonly MoveOrder[];
  readonly defenders: readonly Combatant[];
  readonly kind: "assault" | "entry";
  /** An entry: the group standing as defender, its lead first. */
  readonly standing?: readonly FactionId[];
  readonly territoryId: TerritoryId;
}

/** The board the sides rule reads in this step: the start, with this turn's treaties and wars. */
export function frontBoard(front: Pick<Front, "diplomacy" | "start">): GameState {
  return front.diplomacy === undefined ? front.start : { ...front.start, diplomacy: front.diplomacy };
}

/**
 * M17-M19 (D1-D7, P4, P5, C3) under the rule of battles with several sides: every territory that
 * moves still head for, in id order. A side moving into ground whose holder grants it Military
 * Access there arrives as a guest. The attacking sides are grouped (`groupSides`); each group
 * rolls against the defenders (its share of their defence when there are several groups), from
 * one snapshot of values, the defenders' losses adding up roll by roll. A grade with ground "all"
 * ousts the defenders; among the groups that won, the one with the most attack left holds the
 * place, and the others stay (the place is contested). A partial grade (1 or 2) in a territory
 * with several sub-territories brings its group in beside the defenders (P5); elsewhere it acts as
 * a stalemate (Q-D20-7).
 */
export function resolveFront(scenario: Scenario, front: Front): FrontResolution {
  const board = frontBoard(front);
  const inTransit = new Set(front.continuing.map((order) => order.unitId));
  const targets = [...new Set(front.continuing.map((order) => order.to))].sort(compareIds);
  const arrivals: (SuccessfulMoveOutcome | ReinforcementArrivedOutcome)[] = [];
  const battles: PendingBattle[] = [];
  const crises: Crisis[] = [];
  const leaving: Leaving[] = [];
  const stories: PendingStory[] = [];
  let armies = front.armies;
  let next = front.firstIndex;

  for (const territoryId of targets) {
    const entrants = front.continuing.filter((order) => order.to === territoryId);
    const present = Object.values(front.armies).filter((unit) => unit.territoryId === territoryId && !inTransit.has(unit.id) && onGroundBoard(scenario, front.start.raised, unit.id));
    const defending = factionsOf(present);
    const joiners = entrants.filter((order) => defending.includes(order.factionId));
    // Military Access: a side the holder lets stand here arrives as its guest, and defends with it.
    const guests = entrants.filter((order) => !defending.includes(order.factionId) && hostOf(scenario, board, order.factionId, territoryId) !== undefined);
    const advancing = entrants.filter((order) => !defending.includes(order.factionId) && !guests.includes(order));
    arrivals.push(...joiners.map((order): ReinforcementArrivedOutcome => ({ kind: "reinforcement-arrived", order })));
    arrivals.push(...guests.map((order): SuccessfulMoveOutcome => ({ kind: "successful-move", order })));
    armies = replaceArmies(armies, [...joiners, ...guests].map((order) => placeAt(requireArmy(armies, order.unitId), territoryId)));

    const site = siteOf(scenario, front, territoryId, [
      ...present.map((unit) => ({ from: front.origins.get(unit.id) ?? territoryId, unit })),
      ...[...joiners, ...guests].map((order) => ({ from: order.from, unit: requireArmy(front.armies, order.unitId) }))
    ], advancing);
    if (site === "unopposed" || (typeof site === "object" && "walkIn" in site)) {
      arrivals.push(...advancing.map((order): SuccessfulMoveOutcome => ({ kind: "successful-move", order })));
      armies = replaceArmies(armies, advancing.map((order) => placeAt(requireArmy(armies, order.unitId), territoryId)));
      if (site !== "unopposed") {
        const walked = walkIn(scenario, board, territoryId, site.walkIn, advancing);
        crises.push(...walked.crises);
        stories.push(walked);
      }
    } else if (site === "standoff") {
      leaving.push(...advancing.map((order) => bounceOf(scenario, order, factionsOf(advancing))));
    } else if (site !== undefined) {
      const settled = settleSite(scenario, front, board, site, next);
      // D5, D27.1: where every other entrant turned back without a battle, the leader walked in unopposed.
      if (site.kind === "entry" && settled.battles.length === 0) {
        const leaders = new Set(site.defenders.map((combatant) => combatant.unit.id));
        arrivals.push(...advancing.filter((order) => leaders.has(order.unitId)).map((order): SuccessfulMoveOutcome => ({ kind: "successful-move", order })));
      }
      next += settled.battles.length;
      battles.push(...settled.battles);
      crises.push(...settled.story.crises);
      leaving.push(...settled.leaving);
      if (needsStory(settled.story)) stories.push(settled.story);
      armies = removeArmies(replaceArmies(armies, settled.updates), settled.destroyed);
    }
  }
  return { armies, arrivals, battles, crises, leaving, stories };
}

function bounceOf(scenario: Scenario, order: MoveOrder, opposing: readonly FactionId[]): Leaving {
  return {
    from: order.from,
    kind: "return",
    report: { opposingFactionIds: inScenarioOrder(scenario, opposing).filter((id) => id !== order.factionId), order },
    unitId: order.unitId
  };
}

/** Each attacking side's attack, from where its armies come. */
function sideAttacks(scenario: Scenario, front: Front, orders: readonly MoveOrder[]): readonly SideAttack[] {
  return factionsOf(orders).map((factionId) => ({
    attack: fightingSide(scenario, front.start, combatantsOf(front.armies, orders.filter((order) => order.factionId === factionId)), "attack").value,
    factionId
  }));
}

const memberIds = (group: SideGroup): readonly FactionId[] => group.sides.map((side) => side.factionId);

/**
 * M19 with C3, by groups: an empty territory entered by several sides. Sides not at war enter
 * together as one group. One group walks in. With several, the group holding the capital
 * sub-territory (else the last controller) stands as defender when three or more sides enter;
 * otherwise the group with the greatest attack, and a tie bounces everyone.
 */
function siteOf(scenario: Scenario, front: Front, territoryId: TerritoryId, defenders: readonly Combatant[], advancing: readonly MoveOrder[]): Site | { readonly walkIn: SideGroup } | "unopposed" | "standoff" | undefined {
  if (advancing.length === 0) return undefined;
  if (defenders.length > 0) return { attackers: advancing, defenders, kind: "assault", territoryId };
  if (factionsOf(advancing).length === 1) return "unopposed";
  const sides = sideAttacks(scenario, front, advancing);
  const board = frontBoard(front);
  const groups = groupSides(sides, (a, b) => hostile(scenario, board, a, b));
  const [only] = groups;
  if (only !== undefined && groups.length === 1) return { walkIn: only };
  const factionIds = sides.map((side) => side.factionId);
  // C3 with D27.1: the capital holder stands only with an entrant that can fight.
  const capitalHolder = factionIds.length >= 3 ? standingHolder(scenario, front.start, territoryId, factionIds) : undefined;
  const holder = capitalHolder !== undefined
    && hasFighter(scenario, front.start.raised, advancing.filter((order) => order.factionId === capitalHolder).map((order) => order.unitId)) ? capitalHolder : undefined;
  const greatest = Math.max(...groups.map((group) => group.attack));
  const leaders = groups.filter((group) => group.attack === greatest);
  const [leader] = holder === undefined ? leaders : groups.filter((group) => memberIds(group).includes(holder));
  if (leader === undefined || (holder === undefined && leaders.length > 1)) return "standoff";
  const standing = memberIds(leader);
  return {
    attackers: advancing.filter((order) => !standing.includes(order.factionId)),
    defenders: combatantsOf(front.armies, advancing.filter((order) => standing.includes(order.factionId))),
    kind: "entry",
    standing,
    territoryId
  };
}

/** One group of sides walks into an empty place together: its lead holds it, the others stay as guests or in a crisis. */
function walkIn(scenario: Scenario, board: GameState, territoryId: TerritoryId, group: SideGroup, advancing: readonly MoveOrder[]): PendingStory & { readonly crises: readonly Crisis[] } {
  const members = memberIds(group);
  const holder = members[0] as FactionId;
  const settled = settleHoldingGroup(scenario, board, territoryId, holder, members);
  return {
    armies: advancing.map((order) => ({ factionId: order.factionId, planned: settled.endings.get(order.factionId) ?? "held", unitId: order.unitId })),
    contested: settled.crises.length > 0,
    crises: settled.crises,
    defence: 0,
    defenders: [],
    groups: [{ attackLeft: group.attack, defence: 0, sides: group.sides, won: true }],
    holder: { factionId: holder, reason: "only-winner" },
    site: "entry",
    territoryId
  };
}

/** C3: the faction among `factionIds` holding the territory's capital sub-territory, else its last controller. */
export function standingHolder(scenario: Scenario, start: GameState, territoryId: TerritoryId, factionIds: readonly FactionId[]): FactionId | undefined {
  const capital = scenario.index.territories.get(territoryId)?.capitalSubTerritoryId;
  const capitalHolder = capital === undefined ? undefined : start.subTerritories[capital]?.holder;
  if (capitalHolder !== undefined && factionIds.includes(capitalHolder)) return capitalHolder;
  const control = start.control[territoryId];
  return control?.kind === "controlled" && factionIds.includes(control.factionId) ? control.factionId : undefined;
}

/** P5: partial grades take ground only where the territory has several sub-territories and the partition module is on. */
function partialGroundApplies(scenario: Scenario, territoryId: TerritoryId): boolean {
  return scenario.rules.partition !== "none" && (scenario.index.subTerritoriesByTerritory.get(territoryId)?.length ?? 0) > 1;
}

/**
 * D5, D27.1: a side that cannot attack: none of its units can fight (`canFight`) without
 * company, so it is empty, or made only of generals, units with no attack (trucks, anti-air)
 * and units that cannot attack alone (artillery).
 */
export function cannotAttackAlone(scenario: Scenario, start: Pick<GameState, "raised">, units: readonly UnitState[]): boolean {
  return !units.some((unit) => {
    const type = typeOf(scenario, start.raised, unit.id);
    return canFight(scenario, start.raised, unit.id) && !type.effects.some((effect) => effect.kind === "cannot-attack-alone");
  });
}

interface SettledSite {
  readonly battles: readonly PendingBattle[];
  readonly destroyed: readonly UnitId[];
  readonly leaving: readonly Leaving[];
  readonly story: PendingStory;
  readonly updates: readonly UnitState[];
}

/** A group's roll, once fought. */
interface GroupRoll {
  readonly battle: FoughtBattle;
  readonly group: SideGroup;
}

/** A side's attack left after its own losses: the fighting value of its survivors. */
function attackLeftOf(scenario: Scenario, start: GameState, battle: FoughtBattle): number {
  return battle.attackerCasualties.survivors.reduce((sum, unit) => sum + fightingValue(scenario, start.raised, unit, "attack"), 0);
}

/**
 * Who holds a place several groups won (rule 3): the group with the most attack left, its lead in
 * front; a tie is broken as standing roles break one: the side holding the capital, else the last
 * holder, else the first in id order among the tied groups' leads.
 */
export function holderAmong(scenario: Scenario, start: GameState, territoryId: TerritoryId, winners: readonly { readonly attackLeft: number; readonly lead: FactionId }[]): { readonly factionId: FactionId; readonly reason: HolderReason } | undefined {
  const [first] = winners;
  if (first === undefined) return undefined;
  if (winners.length === 1) return { factionId: first.lead, reason: "only-winner" };
  const most = Math.max(...winners.map((winner) => winner.attackLeft));
  const tied = winners.filter((winner) => winner.attackLeft === most).map((winner) => winner.lead).sort(compareIds);
  if (tied.length === 1) return { factionId: tied[0] as FactionId, reason: "most-attack-left" };
  return { factionId: standingHolder(scenario, start, territoryId, tied) ?? (tied[0] as FactionId), reason: "tie-broken" };
}

function settleSite(scenario: Scenario, front: Front, board: GameState, site: Site, firstIndex: number): SettledSite {
  const { start } = front;
  const defenderFactionIds = factionsOf(site.defenders.map((combatant) => combatant.unit));
  const leaving: Leaving[] = [];
  const updates: UnitState[] = [];
  let current = front.armies;
  let scratch = front.scratch;
  const groups = groupSides(sideAttacks(scenario, front, site.attackers), (a, b) => hostile(scenario, board, a, b));
  const ordersOf = (group: SideGroup): readonly MoveOrder[] => site.attackers.filter((order) => memberIds(group).includes(order.factionId));
  // D5, D27.1: a group with nothing that can attack (artillery alone, nothing that fights) turns back without a battle.
  const able = groups.filter((group) => !cannotAttackAlone(scenario, start, combatantsOf(front.armies, ordersOf(group)).map((combatant) => combatant.unit)));
  for (const group of groups.filter((candidate) => !able.includes(candidate))) {
    for (const order of ordersOf(group)) {
      leaving.push(bounceOf(scenario, order, defenderFactionIds));
      updates.push(requireArmy(front.armies, order.unitId));
    }
  }
  const defenderRole = site.kind === "entry" ? "attack" : "defence";
  const defence = fightingSide(scenario, start, site.defenders, defenderRole).value;
  const shares = splitDefence(defence, able.map((group) => group.attack));
  const rolls: GroupRoll[] = [];
  able.forEach((group, place) => {
    const members = memberIds(group);
    const lead = members[0] as FactionId;
    const combined = members.length > 1 ? { combined: members } : {};
    const index = firstIndex + rolls.length;
    const battle = fight(scenario, { ...front, ...(scratch === undefined ? {} : { scratch }) }, current, {
      attackerFactionId: lead,
      attackers: combatantsOf(front.armies, ordersOf(group)),
      ...combined,
      context: { attackerFactionId: lead, ...(members.length > 1 ? { attackerFactionIds: members } : {}), defenderFactionIds, diggingIn: site.kind === "assault", territoryId: site.territoryId },
      ...(able.length > 1 ? { defenceShare: shares[place] ?? defence } : {}),
      defenderRole,
      defenders: site.defenders
    }, index, rollD20(front.dice(index)));
    rolls.push({ battle, group });
    // R11: an aircraft shot down over this battle is not over the next one here.
    if (scratch?.air !== undefined && battle.air !== undefined) scratch = { ...scratch, air: flightsAfter(scratch.air, battle.air) };
    // M17: the defenders take every result; their losses add up roll by roll.
    const gone = battle.defenderCasualties.losses.filter((loss) => loss.destroyed).map((loss) => loss.unitId);
    current = removeArmies(replaceArmies(current, battle.defenderCasualties.survivors), gone);
  });

  const defendersLeft = site.defenders.flatMap(({ unit }) => current[unit.id] ?? []);
  const defendersFight = defendersLeft.some((unit) => !isGeneralUnit(scenario, start.raised, unit.id));
  const attackerLeft = (battle: FoughtBattle) => fightingSurvivors(scenario, start, battle.attackerCasualties).length > 0;
  // M18: a whole-territory grade, or no defender left to hold, wins the place for the group.
  const won = (battle: FoughtBattle): boolean => attackerLeft(battle) && (battle.grade.ground === "all" || !defendersFight);
  const winners = rolls.filter(({ battle }) => won(battle));
  const ousted = rolls.some(({ battle }) => battle.grade.ground === "all") || !defendersFight;
  const holder = holderAmong(scenario, start, site.territoryId, winners.map(({ battle, group }) => ({ attackLeft: attackLeftOf(scenario, start, battle), lead: memberIds(group)[0] as FactionId })));
  const holding = winners.find(({ group }) => memberIds(group)[0] === holder?.factionId);
  const partial = site.kind === "assault" && !ousted && partialGroundApplies(scenario, site.territoryId);
  const partialIn = (battle: FoughtBattle): boolean => partial && battle.grade.ground !== "all" && battle.grade.ground !== 0 && attackerLeft(battle);
  const entering = new Set(rolls.filter(({ battle }) => won(battle) || partialIn(battle)).map(({ battle }) => battle.index));
  // An entry the attackers did not win: the standing group holds it, its lead in front.
  const standingLead = site.standing?.[0];
  const keeper = holder?.factionId ?? (!ousted ? standingLead : undefined);
  const keeperGroup = holding !== undefined ? memberIds(holding.group) : !ousted && site.standing !== undefined ? site.standing : [];
  const inGroup = keeper === undefined ? { crises: [], endings: new Map<FactionId, PlannedEnding>() } : settleHoldingGroup(scenario, board, site.territoryId, keeper, keeperGroup);
  const occupation: Occupation = holder !== undefined ? { factionId: holder.factionId, kind: "taken" }
    : !ousted ? (standingLead === undefined ? { kind: "held" } : { factionId: standingLead, kind: "taken" })
    : { kind: "left-empty" };
  const othersStay = entering.size > (holding === undefined ? 0 : 1);
  const contested = othersStay || inGroup.crises.length > 0 || (!ousted && entering.size > 0);

  const battles = rolls.map(({ battle }): PendingBattle => {
    // The holder's roll takes the place whole; another winner's takes no ground (it stays, contesting it); a partial grade takes its part.
    const ground = !entering.has(battle.index) ? 0 : battle.index === holding?.battle.index ? "all" : won(battle) ? 0 : battle.grade.ground;
    return {
      battle: { ...battle, ground },
      report: {
        demoralizedUnitIds: [...battle.attackerCasualties.demoralized, ...battle.defenderCasualties.demoralized],
        losses: [...battle.attackerCasualties.losses, ...battle.defenderCasualties.losses],
        retreats: [],
        surrenderedUnitIds: []
      },
      site: { kind: site.kind, occupation, territoryId: site.territoryId }
    };
  });

  const planned = new Map<UnitId, PlannedEnding>();
  for (const { battle } of rolls) {
    for (const unit of battle.attackerCasualties.survivors) {
      if (entering.has(battle.index)) {
        updates.push(placeAt(unit, site.territoryId));
        planned.set(unit.id, inGroup.endings.get(unit.factionId) ?? "contested");
      } else {
        updates.push(unit);
        planned.set(unit.id, "leaving");
        leaving.push({ from: originOf(front, unit.id), kind: "return", report: { battleIndex: battle.index }, unitId: unit.id });
      }
    }
  }
  const ouster = rolls.find(({ battle }) => battle.grade.ground === "all")?.battle ?? rolls[0]?.battle;
  for (const unit of defendersLeft) {
    if (ousted && ouster !== undefined && site.kind === "assault") {
      leaving.push({ from: site.territoryId, kind: "retreat", report: { battleIndex: ouster.index }, unitId: unit.id });
      updates.push(placeAt(unit, site.territoryId));
      planned.set(unit.id, "leaving");
    } else if (ousted && ouster !== undefined) {
      // An ousted standing entrant never got in: it returns to its origin (M21).
      leaving.push({ from: originOf(front, unit.id), kind: "return", report: { battleIndex: ouster.index }, unitId: unit.id });
      updates.push(unit);
      planned.set(unit.id, "leaving");
    } else {
      updates.push(placeAt(unit, site.territoryId));
      planned.set(unit.id, inGroup.endings.get(unit.factionId) ?? (contested ? "contested" : "held"));
    }
  }
  const destroyed = [
    ...rolls.flatMap(({ battle }) => battle.attackerCasualties.losses.filter((loss) => loss.destroyed).map((loss) => loss.unitId)),
    ...site.defenders.map(({ unit }) => unit.id).filter((id) => current[id] === undefined)
  ];
  const guestIds = new Set(site.defenders.filter(({ unit }) => isGuest(scenario, board, { factionId: unit.factionId, territoryId: site.territoryId })).map(({ unit }) => unit.factionId));
  const secretGuest = (factionId: FactionId): boolean => {
    const host = hostOf(scenario, board, factionId, site.territoryId);
    return host !== undefined && secretAccess(board, host, factionId, site.territoryId);
  };
  const defenderSides = factionsOf(site.defenders.map(({ unit }) => unit)).map((factionId) => ({
    factionId,
    // A guest under secret access is told as a defender: others do not learn of the access.
    guest: site.kind === "assault" && guestIds.has(factionId) && !secretGuest(factionId),
    value: fightingSide(scenario, start, site.defenders.filter(({ unit }) => unit.factionId === factionId), defenderRole).value
  }));
  const all = [...site.defenders.map(({ unit }) => unit), ...site.attackers.map((order) => requireArmy(front.armies, order.unitId))];
  // The defenders held: the side holding the place whole (its guests beside it), else the standing entrant, else the first defender.
  const defendedBy = ousted ? undefined : keeper ?? wholeHolder(scenario, board, site.territoryId, defenderFactionIds) ?? defenderFactionIds[0];
  const story: PendingStory = {
    armies: all.map((unit) => ({ factionId: unit.factionId, planned: planned.get(unit.id) ?? "leaving", unitId: unit.id })),
    contested,
    crises: inGroup.crises,
    defence,
    defenders: defenderSides,
    groups: groups.map((group) => {
      const roll = rolls.find((entry) => entry.group === group);
      const place = able.indexOf(group);
      return {
        attackLeft: roll === undefined ? 0 : attackLeftOf(scenario, start, roll.battle),
        ...(roll === undefined ? {} : { battleIndex: roll.battle.index }),
        defence: place < 0 ? defence : shares[place] ?? defence,
        sides: group.sides,
        won: roll !== undefined && won(roll.battle)
      };
    }),
    ...(holder !== undefined ? { holder } : defendedBy === undefined ? {} : { holder: { factionId: defendedBy, reason: "defended" as const } }),
    site: site.kind,
    territoryId: site.territoryId
  };
  return { battles, destroyed, leaving, story, updates };
}

function originOf(front: Front, id: UnitId): TerritoryId {
  const origin = front.origins.get(id);
  if (origin === undefined) throw new Error(`Invariant violated: army "${id}" moved without an origin.`);
  return origin;
}
