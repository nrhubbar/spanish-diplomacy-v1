import { capitalOf } from "../lookup";
import { isGeneralUnit, onGroundBoard, requireTypeOfUnit } from "../units/lookup";
import {
  type Armies,
  type Combatant,
  combatantsOf,
  compareIds,
  factionsOf,
  inScenarioOrder,
  placeAt,
  removeArmies,
  replaceArmies,
  requireArmy
} from "../board";
import type { BattleDice } from "../dice";
import { mapNonEmpty, type NonEmptyArray } from "../objects";
import { flightsAfter } from "../air/groundSupport";
import type { Leaving } from "../retreat";
import type {
  Crisis,
  DiplomacyState,
  FactionId,
  GameState,
  HolderReason,
  MoveOrder,
  Occupation,
  ReinforcementArrivedOutcome,
  Scenario,
  SuccessfulMoveOutcome,
  TerritoryId,
  UnitId,
  UnitState
} from "../types";
import { type BattleInput, fight, type FoughtBattle, type PendingBattle, rollD20 } from "./battle";
import { fightingSurvivors } from "./grades";
import { fightingSide } from "./modifiers";
import { canFight, hasFighter } from "../units/fighting";
import { fightingValue } from "./rules";
import {
  groupSides,
  hostile,
  hostOf,
  isGuest,
  secretAccess,
  type SideAttack,
  type SideGroup,
  splitDefence,
  wholeHolder
} from "./sides";
import { needsStory, type PendingStory, type PlannedEnding, settleHoldingGroup } from "./story";

/** The result of the territory-battle step. */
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

/** What the territory-battle step reads. */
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
 * Under the rule of battles with several sides: every territory that
 * moves still head for, in id order. A side moving into ground whose holder grants it Military
 * Access there arrives as a guest. The attacking sides are grouped (`groupSides`); each group
 * rolls against the defenders (its share of their defence when there are several groups), from
 * one snapshot of values, the defenders' losses adding up roll by roll. A grade with ground "all"
 * ousts the defenders; among the groups that won, the one with the most attack left holds the
 * place, and the others stay (the place is contested). A partial grade (1 or 2) in a territory
 * with several sub-territories brings its group in beside the defenders; elsewhere it acts as
 * a stalemate.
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
    const present = Object.values(front.armies).filter(
      (unit) =>
        unit.territoryId === territoryId &&
        !inTransit.has(unit.id) &&
        onGroundBoard(scenario, front.start.raised, unit.id)
    );
    const defending = factionsOf(present);
    const joiners = entrants.filter((order) => defending.includes(order.factionId));
    // Military Access: a side the holder lets stand here arrives as its guest, and defends with it.
    const guests = entrants.filter(
      (order) =>
        !defending.includes(order.factionId) && hostOf(scenario, board, order.factionId, territoryId) !== undefined
    );
    const advancing = entrants.filter((order) => !defending.includes(order.factionId) && !guests.includes(order));
    arrivals.push(...joiners.map((order): ReinforcementArrivedOutcome => ({ kind: "reinforcement-arrived", order })));
    arrivals.push(...guests.map((order): SuccessfulMoveOutcome => ({ kind: "successful-move", order })));
    armies = replaceArmies(
      armies,
      [...joiners, ...guests].map((order) => placeAt(requireArmy(armies, order.unitId), territoryId))
    );

    const site = siteOf(
      scenario,
      front,
      territoryId,
      [
        ...present.map((unit) => ({ from: front.origins.get(unit.id) ?? territoryId, unit })),
        ...[...joiners, ...guests].map((order) => ({ from: order.from, unit: requireArmy(front.armies, order.unitId) }))
      ],
      advancing
    );
    if (site === "unopposed" || (typeof site === "object" && "walkIn" in site)) {
      arrivals.push(...advancing.map((order): SuccessfulMoveOutcome => ({ kind: "successful-move", order })));
      armies = replaceArmies(
        armies,
        advancing.map((order) => placeAt(requireArmy(armies, order.unitId), territoryId))
      );
      if (site !== "unopposed") {
        const walked = walkIn(scenario, board, territoryId, site.walkIn, advancing);
        crises.push(...walked.crises);
        stories.push(walked);
      }
    } else if (site === "standoff") {
      leaving.push(...advancing.map((order) => bounceOf(scenario, order, factionsOf(advancing))));
    } else if (site !== undefined) {
      const settled = settleSite(scenario, front, board, site, next);
      // Where every other entrant turned back without a battle, the leader walked in unopposed.
      if (site.kind === "entry" && settled.battles.length === 0) {
        const leaders = new Set(site.defenders.map((combatant) => combatant.unit.id));
        arrivals.push(
          ...advancing
            .filter((order) => leaders.has(order.unitId))
            .map((order): SuccessfulMoveOutcome => ({ kind: "successful-move", order }))
        );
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
    attack: fightingSide(
      scenario,
      front.start,
      combatantsOf(
        front.armies,
        orders.filter((order) => order.factionId === factionId)
      ),
      "attack"
    ).value,
    factionId
  }));
}

const memberIds = (group: SideGroup): NonEmptyArray<FactionId> => mapNonEmpty(group.sides, (side) => side.factionId);

/**
 * By groups: an empty territory entered by several sides. Sides not at war enter
 * together as one group. One group walks in. With several, the group holding the capital
 * sub-territory (else the last controller) stands as defender when three or more sides enter;
 * otherwise the group with the greatest attack, and a tie bounces everyone.
 */
function siteOf(
  scenario: Scenario,
  front: Front,
  territoryId: TerritoryId,
  defenders: readonly Combatant[],
  advancing: readonly MoveOrder[]
): Site | { readonly walkIn: SideGroup } | "unopposed" | "standoff" | undefined {
  if (advancing.length === 0) return undefined;
  if (defenders.length > 0) return { attackers: advancing, defenders, kind: "assault", territoryId };
  if (factionsOf(advancing).length === 1) return "unopposed";
  const sides = sideAttacks(scenario, front, advancing);
  const board = frontBoard(front);
  const groups = groupSides(sides, (a, b) => hostile(scenario, board, a, b));
  const [only] = groups;
  if (only !== undefined && groups.length === 1) return { walkIn: only };
  const factionIds = sides.map((side) => side.factionId);
  // The capital holder stands only with an entrant that can fight.
  const capitalHolder =
    factionIds.length >= 3 ? standingHolder(scenario, front.start, territoryId, factionIds) : undefined;
  const holder =
    capitalHolder !== undefined &&
    hasFighter(
      scenario,
      front.start.raised,
      advancing.filter((order) => order.factionId === capitalHolder).map((order) => order.unitId)
    )
      ? capitalHolder
      : undefined;
  const greatest = Math.max(...groups.map((group) => group.attack));
  const leaders = groups.filter((group) => group.attack === greatest);
  const [leader] = holder === undefined ? leaders : groups.filter((group) => memberIds(group).includes(holder));
  if (leader === undefined || (holder === undefined && leaders.length > 1)) return "standoff";
  const standing = memberIds(leader);
  return {
    attackers: advancing.filter((order) => !standing.includes(order.factionId)),
    defenders: combatantsOf(
      front.armies,
      advancing.filter((order) => standing.includes(order.factionId))
    ),
    kind: "entry",
    standing,
    territoryId
  };
}

/** One group of sides walks into an empty place together: its lead holds it, the others stay as guests or in a crisis. */
function walkIn(
  scenario: Scenario,
  board: GameState,
  territoryId: TerritoryId,
  group: SideGroup,
  advancing: readonly MoveOrder[]
): PendingStory & { readonly crises: readonly Crisis[] } {
  const members = memberIds(group);
  const [holder] = members;
  const settled = settleHoldingGroup(scenario, board, territoryId, holder, members);
  return {
    armies: advancing.map((order) => ({
      factionId: order.factionId,
      planned: settled.endings.get(order.factionId) ?? "held",
      unitId: order.unitId
    })),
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

/** The faction among `factionIds` holding the territory's capital sub-territory, else its last controller. */
export function standingHolder(
  scenario: Scenario,
  start: GameState,
  territoryId: TerritoryId,
  factionIds: readonly FactionId[]
): FactionId | undefined {
  const capital = capitalOf(scenario, territoryId);
  const capitalHolder = capital === undefined ? undefined : start.subTerritories[capital]?.holder;
  if (capitalHolder !== undefined && factionIds.includes(capitalHolder)) return capitalHolder;
  const control = start.control[territoryId];
  return control?.kind === "controlled" && factionIds.includes(control.factionId) ? control.factionId : undefined;
}

/** Partial grades take ground only where the territory has several sub-territories and the partition module is on. */
function partialGroundApplies(scenario: Scenario, territoryId: TerritoryId): boolean {
  return (
    scenario.rules.partition !== "none" && (scenario.index.subTerritoriesByTerritory.get(territoryId)?.length ?? 0) > 1
  );
}

/**
 * A side that cannot attack: none of its units can fight (`canFight`) without
 * company, so it is empty, or made only of generals, units with no attack (trucks, anti-air)
 * and units that cannot attack alone (artillery).
 */
export function cannotAttackAlone(
  scenario: Scenario,
  start: Pick<GameState, "raised">,
  units: readonly UnitState[]
): boolean {
  return !units.some((unit) => {
    const type = requireTypeOfUnit(scenario, start.raised, unit.id);
    return (
      canFight(scenario, start.raised, unit.id) && !type.effects.some((effect) => effect.kind === "cannot-attack-alone")
    );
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
export function attackLeftOf(scenario: Scenario, start: GameState, battle: FoughtBattle): number {
  return battle.attackerCasualties.survivors.reduce(
    (sum, unit) => sum + fightingValue(scenario, start.raised, unit, "attack"),
    0
  );
}

/**
 * Who holds a place several groups won (rule 3): the group with the most attack left, its lead in
 * front; a tie is broken as standing roles break one: the side holding the capital, else the last
 * holder, else the first in id order among the tied groups' leads.
 */
export function holderAmong(
  scenario: Scenario,
  start: GameState,
  territoryId: TerritoryId,
  winners: readonly { readonly attackLeft: number; readonly lead: FactionId }[]
): { readonly factionId: FactionId; readonly reason: HolderReason } | undefined {
  const [first] = winners;
  if (first === undefined) return undefined;
  if (winners.length === 1) return { factionId: first.lead, reason: "only-winner" };
  // The most attack left wins; among equals the first in id order stands in until the tie is broken.
  const top = winners.reduce((best, winner) =>
    winner.attackLeft > best.attackLeft ||
    (winner.attackLeft === best.attackLeft && compareIds(winner.lead, best.lead) < 0)
      ? winner
      : best
  );
  const tied = winners
    .filter((winner) => winner.attackLeft === top.attackLeft)
    .map((winner) => winner.lead)
    .sort(compareIds);
  if (tied.length === 1) return { factionId: top.lead, reason: "most-attack-left" };
  return { factionId: standingHolder(scenario, start, territoryId, tied) ?? top.lead, reason: "tie-broken" };
}

/**
 * One site's battles: groups that cannot attack turn back, the others roll against their share of
 * the defence, then the site's holder, its ground and every army's ending are settled.
 */
function settleSite(scenario: Scenario, front: Front, board: GameState, site: Site, firstIndex: number): SettledSite {
  const groups = groupSides(sideAttacks(scenario, front, site.attackers), (a, b) => hostile(scenario, board, a, b));
  const sorted = sortGroups(scenario, front, site, groups);
  const fought = fightSite(scenario, front, site, sorted.able, firstIndex);
  const decision = decideSite(scenario, front, board, site, fought);
  const endings = endingsAtSite(front, site, fought, decision);
  const destroyed = [
    ...fought.rolls.flatMap(({ battle }) =>
      battle.attackerCasualties.losses.filter((loss) => loss.destroyed).map((loss) => loss.unitId)
    ),
    ...site.defenders.map(({ unit }) => unit.id).filter((id) => fought.armies[id] === undefined)
  ];
  return {
    battles: pendingAtSite(site, fought, decision),
    destroyed,
    leaving: [...sorted.leaving, ...endings.leaving],
    story: siteStory(scenario, front, board, site, groups, sorted.able, fought, decision, endings.planned),
    updates: [...sorted.updates, ...endings.updates]
  };
}

/** The orders a group's members gave at the site. */
function ordersOf(site: Site, group: SideGroup): readonly MoveOrder[] {
  return site.attackers.filter((order) => memberIds(group).includes(order.factionId));
}

/** A group with nothing that can attack (artillery alone, nothing that fights) turns back without a battle. */
function sortGroups(
  scenario: Scenario,
  front: Front,
  site: Site,
  groups: readonly SideGroup[]
): {
  readonly able: readonly SideGroup[];
  readonly leaving: readonly Leaving[];
  readonly updates: readonly UnitState[];
} {
  const defenderFactionIds = factionsOf(site.defenders.map((combatant) => combatant.unit));
  const unitsOf = (group: SideGroup) => combatantsOf(front.armies, ordersOf(site, group)).map(({ unit }) => unit);
  const able = groups.filter((group) => !cannotAttackAlone(scenario, front.start, unitsOf(group)));
  const turned = groups.filter((group) => !able.includes(group)).flatMap((group) => ordersOf(site, group));
  return {
    able,
    leaving: turned.map((order) => bounceOf(scenario, order, defenderFactionIds)),
    updates: turned.map((order) => requireArmy(front.armies, order.unitId))
  };
}

/** The rolls at one site, and the armies as the defenders' losses left them. */
interface SiteFight {
  readonly armies: Armies;
  readonly defence: number;
  readonly defenderRole: "attack" | "defence";
  readonly rolls: readonly GroupRoll[];
  readonly shares: readonly number[];
}

/** Each able group rolls against its share of the defence; the defenders take every result, their losses adding up. */
function fightSite(
  scenario: Scenario,
  front: Front,
  site: Site,
  able: readonly SideGroup[],
  firstIndex: number
): SiteFight {
  const defenderFactionIds = factionsOf(site.defenders.map((combatant) => combatant.unit));
  const defenderRole = site.kind === "entry" ? "attack" : "defence";
  const defence = fightingSide(scenario, front.start, site.defenders, defenderRole).value;
  const shares = splitDefence(
    defence,
    able.map((group) => group.attack)
  );
  const rolls: GroupRoll[] = [];
  let current = front.armies;
  let scratch = front.scratch;
  able.forEach((group, place) => {
    const members = memberIds(group);
    const [lead] = members;
    const combined = members.length > 1 ? { combined: members } : {};
    const index = firstIndex + rolls.length;
    const battle = fight(
      scenario,
      { ...front, ...(scratch === undefined ? {} : { scratch }) },
      current,
      {
        attackerFactionId: lead,
        attackers: combatantsOf(front.armies, ordersOf(site, group)),
        ...combined,
        context: {
          attackerFactionId: lead,
          ...(members.length > 1 ? { attackerFactionIds: members } : {}),
          defenderFactionIds,
          diggingIn: site.kind === "assault",
          territoryId: site.territoryId
        },
        ...(able.length > 1 ? { defenceShare: shares[place] ?? defence } : {}),
        defenderRole,
        defenders: site.defenders
      },
      index,
      rollD20(front.dice(index))
    );
    rolls.push({ battle, group });
    // An aircraft shot down over this battle is not over the next one here.
    if (scratch?.air !== undefined && battle.air !== undefined)
      scratch = { ...scratch, air: flightsAfter(scratch.air, battle.air) };
    const gone = battle.defenderCasualties.losses.filter((loss) => loss.destroyed).map((loss) => loss.unitId);
    current = removeArmies(replaceArmies(current, battle.defenderCasualties.survivors), gone);
  });
  return { armies: current, defence, defenderRole, rolls, shares };
}

/** Who holds the site after its rolls, and which rolls take ground there. */
interface SiteDecision {
  readonly contested: boolean;
  readonly defendersLeft: readonly UnitState[];
  /** Rolls whose attackers enter the place. */
  readonly entering: ReadonlySet<number>;
  readonly holder: ReturnType<typeof holderAmong>;
  readonly holding: GroupRoll | undefined;
  readonly inGroup: ReturnType<typeof settleHoldingGroup>;
  /** The faction that keeps the place: the holder, else the standing group's lead when not ousted. */
  readonly keeper: FactionId | undefined;
  readonly occupation: Occupation;
  /** No defender is left to hold the place, or a roll took it whole. */
  readonly ousted: boolean;
  readonly won: (battle: FoughtBattle) => boolean;
}

function decideSite(scenario: Scenario, front: Front, board: GameState, site: Site, fought: SiteFight): SiteDecision {
  const { start } = front;
  const { rolls } = fought;
  const defendersLeft = site.defenders.flatMap(({ unit }) => fought.armies[unit.id] ?? []);
  const defendersFight = defendersLeft.some((unit) => !isGeneralUnit(scenario, start.raised, unit.id));
  const attackerLeft = (battle: FoughtBattle) =>
    fightingSurvivors(scenario, start, battle.attackerCasualties).length > 0;
  // A whole-territory grade, or no defender left to hold, wins the place for the group.
  const won = (battle: FoughtBattle): boolean =>
    attackerLeft(battle) && (battle.grade.ground === "all" || !defendersFight);
  const winners = rolls.filter(({ battle }) => won(battle));
  const ousted = rolls.some(({ battle }) => battle.grade.ground === "all") || !defendersFight;
  const holder = holderAmong(
    scenario,
    start,
    site.territoryId,
    winners.map(({ battle, group }) => ({
      attackLeft: attackLeftOf(scenario, start, battle),
      lead: memberIds(group)[0]
    }))
  );
  const holding = winners.find(({ group }) => memberIds(group)[0] === holder?.factionId);
  const partial = site.kind === "assault" && !ousted && partialGroundApplies(scenario, site.territoryId);
  const partialIn = (battle: FoughtBattle): boolean =>
    partial && battle.grade.ground !== "all" && battle.grade.ground !== 0 && attackerLeft(battle);
  const entering = new Set(
    rolls.filter(({ battle }) => won(battle) || partialIn(battle)).map(({ battle }) => battle.index)
  );
  // An entry the attackers did not win: the standing group holds it, its lead in front.
  const standing = ousted ? undefined : site.standing;
  const keeper = holder?.factionId ?? standing?.[0];
  const keeperGroup = holding === undefined ? (standing ?? []) : memberIds(holding.group);
  const inGroup =
    keeper === undefined
      ? { crises: [], endings: new Map<FactionId, PlannedEnding>() }
      : settleHoldingGroup(scenario, board, site.territoryId, keeper, keeperGroup);
  const othersStay = entering.size > (holding === undefined ? 0 : 1);
  return {
    contested: othersStay || inGroup.crises.length > 0 || (!ousted && entering.size > 0),
    defendersLeft,
    entering,
    holder,
    holding,
    inGroup,
    keeper,
    occupation: siteOccupation(holder, ousted, standing),
    ousted,
    won
  };
}

/** The place taken by the holder, kept by the standing group or the defenders, or left empty. */
function siteOccupation(
  holder: SiteDecision["holder"],
  ousted: boolean,
  standing: readonly FactionId[] | undefined
): Occupation {
  if (holder !== undefined) return { factionId: holder.factionId, kind: "taken" };
  if (ousted) return { kind: "left-empty" };
  const [lead] = standing ?? [];
  return lead === undefined ? { kind: "held" } : { factionId: lead, kind: "taken" };
}

/**
 * The ground a roll takes: the holder's roll takes the place whole; another winner's takes none
 * (it stays, contesting it); a partial grade takes its part; a roll that does not enter takes none.
 */
function groundTaken(battle: FoughtBattle, decision: SiteDecision): FoughtBattle["grade"]["ground"] {
  if (!decision.entering.has(battle.index)) return 0;
  if (battle.index === decision.holding?.battle.index) return "all";
  return decision.won(battle) ? 0 : battle.grade.ground;
}

function pendingAtSite(site: Site, fought: SiteFight, decision: SiteDecision): PendingBattle[] {
  return fought.rolls.map(({ battle }): PendingBattle => ({
    battle: { ...battle, ground: groundTaken(battle, decision) },
    report: {
      demoralizedUnitIds: [...battle.attackerCasualties.demoralized, ...battle.defenderCasualties.demoralized],
      losses: [...battle.attackerCasualties.losses, ...battle.defenderCasualties.losses],
      retreats: [],
      surrenderedUnitIds: []
    },
    site: { kind: site.kind, occupation: decision.occupation, territoryId: site.territoryId }
  }));
}

/**
 * Where every army at the site ends: attackers whose roll enters stay (as their group settles),
 * the others return; ousted defenders retreat (an ousted standing entrant returns to its
 * origin, never having got in), and defenders who held stay.
 */
function endingsAtSite(
  front: Front,
  site: Site,
  fought: SiteFight,
  decision: SiteDecision
): {
  readonly leaving: readonly Leaving[];
  readonly planned: ReadonlyMap<UnitId, PlannedEnding>;
  readonly updates: readonly UnitState[];
} {
  const leaving: Leaving[] = [];
  const updates: UnitState[] = [];
  const planned = new Map<UnitId, PlannedEnding>();
  const { endings } = decision.inGroup;
  for (const { battle } of fought.rolls) {
    for (const unit of battle.attackerCasualties.survivors) {
      if (decision.entering.has(battle.index)) {
        updates.push(placeAt(unit, site.territoryId));
        planned.set(unit.id, endings.get(unit.factionId) ?? "contested");
        continue;
      }
      updates.push(unit);
      planned.set(unit.id, "leaving");
      const report = { battleIndex: battle.index };
      leaving.push({ from: originOf(front, unit.id), kind: "return", report, unitId: unit.id });
    }
  }
  const ouster = fought.rolls.find(({ battle }) => battle.grade.ground === "all")?.battle ?? fought.rolls[0]?.battle;
  for (const unit of decision.defendersLeft) {
    if (!decision.ousted || ouster === undefined) {
      updates.push(placeAt(unit, site.territoryId));
      planned.set(unit.id, endings.get(unit.factionId) ?? (decision.contested ? "contested" : "held"));
      continue;
    }
    const report = { battleIndex: ouster.index };
    planned.set(unit.id, "leaving");
    if (site.kind === "assault") {
      leaving.push({ from: site.territoryId, kind: "retreat", report, unitId: unit.id });
      updates.push(placeAt(unit, site.territoryId));
    } else {
      leaving.push({ from: originOf(front, unit.id), kind: "return", report, unitId: unit.id });
      updates.push(unit);
    }
  }
  return { leaving, planned, updates };
}

/** The site told as one story: its sides, each group's roll and share, and who holds the place. */
function siteStory(
  scenario: Scenario,
  front: Front,
  board: GameState,
  site: Site,
  groups: readonly SideGroup[],
  able: readonly SideGroup[],
  fought: SiteFight,
  decision: SiteDecision,
  planned: ReadonlyMap<UnitId, PlannedEnding>
): PendingStory {
  const { start } = front;
  const { defence, rolls } = fought;
  const defenderFactionIds = factionsOf(site.defenders.map((combatant) => combatant.unit));
  const all = [
    ...site.defenders.map(({ unit }) => unit),
    ...site.attackers.map((order) => requireArmy(front.armies, order.unitId))
  ];
  // The defenders held: the side holding the place whole (its guests beside it), else the standing entrant, else the first defender.
  const defendedBy = decision.ousted
    ? undefined
    : (decision.keeper ?? wholeHolder(scenario, board, site.territoryId, defenderFactionIds) ?? defenderFactionIds[0]);
  return {
    armies: all.map((unit) => ({
      factionId: unit.factionId,
      planned: planned.get(unit.id) ?? "leaving",
      unitId: unit.id
    })),
    contested: decision.contested,
    crises: decision.inGroup.crises,
    defence,
    defenders: defenderSidesAt(scenario, front, board, site, fought.defenderRole),
    groups: groups.map((group) => {
      const roll = rolls.find((entry) => entry.group === group);
      const place = able.indexOf(group);
      return {
        attackLeft: roll === undefined ? 0 : attackLeftOf(scenario, start, roll.battle),
        ...(roll === undefined ? {} : { battleIndex: roll.battle.index }),
        defence: place < 0 ? defence : (fought.shares[place] ?? defence),
        sides: group.sides,
        won: roll !== undefined && decision.won(roll.battle)
      };
    }),
    ...storyHolder(decision.holder, defendedBy),
    site: site.kind,
    territoryId: site.territoryId
  };
}

/** The holder a story names: the winner who took the place, else the side that defended it, else none. */
function storyHolder(holder: SiteDecision["holder"], defendedBy: FactionId | undefined): Pick<PendingStory, "holder"> {
  if (holder !== undefined) return { holder };
  return defendedBy === undefined ? {} : { holder: { factionId: defendedBy, reason: "defended" } };
}

/** The defending sides and their values; a guest under secret access is told as a defender, so others do not learn of the access. */
function defenderSidesAt(
  scenario: Scenario,
  front: Front,
  board: GameState,
  site: Site,
  defenderRole: "attack" | "defence"
): PendingStory["defenders"] {
  const guestIds = new Set(
    site.defenders
      .filter(({ unit }) => isGuest(scenario, board, { factionId: unit.factionId, territoryId: site.territoryId }))
      .map(({ unit }) => unit.factionId)
  );
  const secretGuest = (factionId: FactionId): boolean => {
    const host = hostOf(scenario, board, factionId, site.territoryId);
    return host !== undefined && secretAccess(board, host, factionId, site.territoryId);
  };
  return factionsOf(site.defenders.map(({ unit }) => unit)).map((factionId) => ({
    factionId,
    guest: site.kind === "assault" && guestIds.has(factionId) && !secretGuest(factionId),
    value: fightingSide(
      scenario,
      front.start,
      site.defenders.filter(({ unit }) => unit.factionId === factionId),
      defenderRole
    ).value
  }));
}

function originOf(front: Front, id: UnitId): TerritoryId {
  const origin = front.origins.get(id);
  if (origin === undefined) throw new Error(`Invariant violated: army "${id}" moved without an origin.`);
  return origin;
}
