import { armyValue, oddsForValues } from "../engine/combat";
import { territoryIncome } from "../engine/economy/income";
import { citiesIn, isSeaZone, requireAiProfile, requireFaction, requireTerritory } from "../engine/lookup";
import type { AiProfile, FactionId, GameState, Scenario, TerritoryId, UnitId, UnitState } from "../engine/types";
import { hostOf } from "../engine/d20/sides";
import { canFight } from "../engine/units/fighting";
import { goalOf } from "../engine/victory";
import { alarmAt, goalGround, type GoalStanding, goalStandings, namedGround, reachesWith } from "./alarm";
import { threatReach } from "./reach";

/**
 * A computer player's reading of the board at the start of a turn, from one faction's point
 * of view. It uses only public information (positions, men, morale, works) and the engine's
 * own battle maths, so it judges odds exactly as the battle rules will. Every answer is
 * cached, because planning asks the same questions many times.
 */
export interface Assessment {
  readonly factionId: FactionId;
  /** The faction's weights, from scenario data (`ai.profiles`). */
  readonly profile: AiProfile;
  /** The army's attack value at the start of the turn. */
  readonly attackOf: (unit: UnitState) => number;
  /**
   * The chance that the strongest hostile faction around a territory takes it from own
   * armies worth `defence` there, if every hostile army next to it attacked (or, at zero
   * defence, simply walked in). Zero when no hostile army can reach it.
   */
  readonly danger: (territoryId: TerritoryId, defence: number) => number;
  /** The army's defence value at the start of the turn. */
  readonly defenceOf: (unit: UnitState) => number;
  /**
   * For a territory another faction controls: the defence its armies next door could bring
   * by moving in this turn, which they may do without a fight. Undefined when none can.
   */
  readonly relief: (territoryId: TerritoryId) => Relief | undefined;
  /**
   * Whether the territory is victory-critical. The faction holds ground there, and a rival
   * that can reach it this turn would reach its goal by taking it whole. Stakes are
   * raised more widely (`stake`): ground of any holder that would win a rival the game, alone or
   * with one other, the ground of a rival near victory, and the ground a rival's goal names.
   */
  readonly isCritical: (territoryId: TerritoryId) => boolean;
  /** Own territories that, left empty together with this one of its own, would let a rival two steps short or nearer win by the two. */
  readonly criticalWith: (territoryId: TerritoryId) => readonly TerritoryId[];
  /**
   * The share of own losses and of the danger at home that count when attacking there: 1, less
   * the nearer victory is for a rival holding ground there, since losing the game costs more.
   */
  readonly risk: (territoryId: TerritoryId) => number;
  /** Whether a rival near victory holds the territory whole: any ground taken there spoils it, off its count. */
  readonly spoils: (territoryId: TerritoryId) => boolean;
  /** The share of the territory's stake that is the income it pays a rival (`stakes.income`): any ground taken there stops it. */
  readonly deniedShare: (territoryId: TerritoryId) => number;
  /** Whether an attack on `target` strikes a rival that would win by taking `origin`. */
  readonly strikesThreat: (origin: TerritoryId, target: TerritoryId) => boolean;
  /**
   * Where the hostile armies able to reach the territory this turn stand (rail and trucks
   * included), demoralized ones too, since they may still walk into empty ground.
   */
  readonly threatOrigins: (territoryId: TerritoryId) => ReadonlySet<TerritoryId>;
  /** Whether the territory is one of the faction's objectives. */
  readonly isObjective: (territoryId: TerritoryId) => boolean;
  /** What holding the territory is worth to the faction. */
  readonly stake: (territoryId: TerritoryId) => number;
}

/** Armies that could move into a faction's own empty territory to defend it. */
export interface Relief {
  readonly defence: number;
  readonly factionId: FactionId;
}

interface Pressure {
  /** Summed attack values of the faction's armies able to attack the territory, by step, rail, road or sea. */
  readonly attack: number;
  /** Summed defence values of its armies able to reach the territory, all of which could move in. */
  readonly defence: number;
  /** The armies that could enter it. */
  readonly units: ReadonlySet<UnitId>;
}

export function assess(scenario: Scenario, state: GameState, factionId: FactionId): Assessment {
  const objectives = new Set<TerritoryId>(requireFaction(scenario, factionId).objectiveTerritoryIds);
  const profile = requireAiProfile(scenario, factionId);
  const forces = hostileForces(scenario, state, factionId);
  const watch = victoryWatch(scenario, state, factionId, profile, forces.pressureOn);
  const worth = territoryWorth(scenario, state, factionId, profile, objectives);
  const stakes = new Map<TerritoryId, number>();
  // A sea zone is nobody's to hold: leaving one, or standing in one, puts nothing at stake.
  const stake = (territoryId: TerritoryId): number =>
    isSeaZone(scenario, territoryId)
      ? 0
      : cached(stakes, territoryId, () => worth.base(territoryId) * (1 + watch.alarmFor(territoryId)));
  const relief = (territoryId: TerritoryId): Relief | undefined => {
    const control = state.control[territoryId];
    if (control?.kind !== "controlled" || control.factionId === factionId) return undefined;
    const defence = forces.pressureOn(territoryId).get(control.factionId)?.defence ?? 0;
    return defence > 0 ? { defence, factionId: control.factionId } : undefined;
  };
  return {
    attackOf: forces.attackOf,
    criticalWith: watch.criticalWith,
    danger: forces.danger,
    defenceOf: forces.defenceOf,
    deniedShare: worth.deniedShare,
    factionId,
    isCritical: watch.isCritical,
    isObjective: (territoryId) => objectives.has(territoryId),
    profile,
    relief,
    risk: (territoryId) => Math.max(profile.victoryAlarm.riskFloor, 1 / (1 + watch.leaderAlarm(territoryId))),
    spoils: (territoryId) => state.control[territoryId]?.kind === "controlled" && watch.leaderAlarm(territoryId) > 0,
    stake,
    strikesThreat: (origin, target) =>
      [...watch.winnersOf(origin), ...watch.pairRivals(origin).map((entry) => entry.factionId)].some((rival) =>
        watch.holdersOf(target).includes(rival)
      ),
    threatOrigins: forces.threatOrigins
  };
}

/** The hostile armies around the faction: their values, reach, the pressure they bring and the danger it means. */
interface HostileForces {
  readonly attackOf: (unit: UnitState) => number;
  readonly danger: (territoryId: TerritoryId, defence: number) => number;
  readonly defenceOf: (unit: UnitState) => number;
  readonly pressureOn: (territoryId: TerritoryId) => ReadonlyMap<FactionId, Pressure>;
  readonly threatOrigins: (territoryId: TerritoryId) => ReadonlySet<TerritoryId>;
}

function hostileForces(scenario: Scenario, state: GameState, factionId: FactionId): HostileForces {
  // Only units that can fight take ground, so only they threaten it or relieve it.
  // Military Access: a side's guests in its own ground stand there without a battle; they threaten nothing of it from there.
  const hostile = Object.values(state.units).filter(
    (unit) =>
      unit.factionId !== factionId &&
      canFight(scenario, state.raised, unit.id) &&
      hostOf(scenario, state, unit.factionId, unit.territoryId) !== factionId
  );
  const attackValues = new Map<UnitId, number>();
  const defenceValues = new Map<UnitId, number>();
  const reaches = new Map<UnitId, ReadonlySet<TerritoryId>>();
  const pressures = new Map<TerritoryId, ReadonlyMap<FactionId, Pressure>>();
  const dangers = new Map<TerritoryId, Map<number, number>>();
  const attackOf = (unit: UnitState): number =>
    cached(attackValues, unit.id, () => armyValue(scenario, state.raised, unit, "attack"));
  const defenceOf = (unit: UnitState): number =>
    cached(defenceValues, unit.id, () => armyValue(scenario, state.raised, unit, "defence"));
  // Each hostile unit's reach is worked out once, rail and trucks included (`threatReach`).
  const reachOf = (unit: UnitState): ReadonlySet<TerritoryId> =>
    cached(reaches, unit.id, () => threatReach(scenario, state, unit));
  const pressureOn = (territoryId: TerritoryId): ReadonlyMap<FactionId, Pressure> =>
    cached(pressures, territoryId, () => {
      const byFaction = new Map<FactionId, Pressure>();
      for (const unit of hostile) {
        if (!reachOf(unit).has(territoryId)) continue;
        const before = byFaction.get(unit.factionId) ?? { attack: 0, defence: 0, units: new Set<UnitId>() };
        // A demoralized army cannot attack, but it may still enter an empty territory.
        byFaction.set(unit.factionId, {
          attack: before.attack + (unit.morale.demoralized ? 0 : attackOf(unit)),
          defence: before.defence + (unit.territoryId === territoryId ? 0 : defenceOf(unit)),
          units: new Set([...before.units, unit.id])
        });
      }
      return byFaction;
    });
  const danger = (territoryId: TerritoryId, defence: number): number =>
    cachedPair(dangers, territoryId, defence, () => {
      const pressure = [...pressureOn(territoryId)];
      if (defence <= 0) return pressure.length > 0 ? 1 : 0;
      let worst = 0;
      for (const [attackerFactionId, entry] of pressure) {
        if (entry.attack <= 0) continue;
        const context = { attackerFactionId, defenderFactionIds: [factionId], diggingIn: true, territoryId };
        worst = Math.max(worst, oddsForValues(scenario, state, context, entry.attack, defence).takeChance);
      }
      return worst;
    });
  const threatOrigins = (territoryId: TerritoryId): ReadonlySet<TerritoryId> =>
    new Set(hostile.filter((unit) => reachOf(unit).has(territoryId)).map((unit) => unit.territoryId));
  return { attackOf, danger, defenceOf, pressureOn, threatOrigins };
}

/** How near each rival is to victory, and which ground that makes critical. */
interface VictoryWatch {
  /** How much a territory's stake is raised by a rival nearing victory. */
  readonly alarmFor: (territoryId: TerritoryId) => number;
  readonly criticalWith: (territoryId: TerritoryId) => readonly TerritoryId[];
  readonly holdersOf: (territoryId: TerritoryId) => readonly FactionId[];
  readonly isCritical: (territoryId: TerritoryId) => boolean;
  /** The alarm of the rival nearest victory with ground there, whole or contested. */
  readonly leaderAlarm: (territoryId: TerritoryId) => number;
  /** The rivals two steps short or nearer that could pair this territory with another to win. */
  readonly pairRivals: (territoryId: TerritoryId) => readonly GoalStanding[];
  /** The rivals that can reach the territory this turn and would meet a victory threshold by taking it whole. */
  readonly winnersOf: (territoryId: TerritoryId) => readonly FactionId[];
}

function victoryWatch(
  scenario: Scenario,
  state: GameState,
  factionId: FactionId,
  profile: AiProfile,
  pressureOn: HostileForces["pressureOn"]
): VictoryWatch {
  const winners = new Map<TerritoryId, readonly FactionId[]>();
  const partners = new Map<FactionId, Map<TerritoryId, readonly TerritoryId[]>>();
  const standings = goalStandings(scenario, state);
  const rivals = standings.filter((entry) => entry.factionId !== factionId);
  const nearRivals = rivals.filter((entry) => entry.stepsShort <= 2);
  // The alarm raises a rival's own ground as it nears victory, so the faction attacks the leader.
  const alarms = new Map(rivals.map((entry) => [entry.factionId, alarmAt(profile, entry.stepsShort)] as const));
  // The ground a rival's goal names is raised as it nears its goal, whoever holds it, so the faction guards it or takes it first.
  const named = rivals.map((entry) => ({
    alarm: alarms.get(entry.factionId) ?? 0,
    ground: namedGround(scenario, entry.factionId)
  }));
  const namedAlarm = (territoryId: TerritoryId): number =>
    Math.max(0, ...named.filter((entry) => entry.ground.has(territoryId)).map((entry) => entry.alarm));
  const holdersOf = (territoryId: TerritoryId): readonly FactionId[] => holdersIn(state, territoryId);
  const leaderAlarm = (territoryId: TerritoryId): number =>
    Math.max(0, ...holdersOf(territoryId).map((holder) => alarms.get(holder) ?? 0));
  // The same captures are asked about again and again (every pair repeats its two singles), so each answer is kept.
  const meets = new Map<string, boolean>();
  const meetsWith = (entry: GoalStanding, taken: readonly TerritoryId[]): boolean =>
    cached(meets, `${entry.factionId}|${[...taken].sort().join("|")}`, () =>
      reachesWith(scenario, state, entry, taken)
    );
  // A territory whose change of hands alone would decide the game for the faction itself.
  const own = standings.find((entry) => entry.factionId === factionId);
  const wins = (territoryId: TerritoryId): boolean => own !== undefined && meetsWith(own, [territoryId]);
  const reachersOf = (territoryId: TerritoryId, rival: FactionId): ReadonlySet<UnitId> =>
    pressureOn(territoryId).get(rival)?.units ?? new Set();
  const winnersOf = (territoryId: TerritoryId): readonly FactionId[] =>
    cached(winners, territoryId, () =>
      rivals
        .filter((entry) => reachersOf(territoryId, entry.factionId).size > 0 && meetsWith(entry, [territoryId]))
        .map((entry) => entry.factionId)
    );
  /** Whether a rival could take both territories this turn, an army for each, and win by the two together though by neither alone. */
  const winsWith = (entry: GoalStanding, territoryId: TerritoryId, other: TerritoryId): boolean => {
    if (other === territoryId) return false;
    const here = reachersOf(territoryId, entry.factionId);
    const there = reachersOf(other, entry.factionId);
    // One army cannot take both: the two need different armies.
    const oneArmy = here.size === 1 && there.size === 1 && [...here].every((id) => there.has(id));
    if (here.size === 0 || there.size === 0 || oneArmy) return false;
    return !meetsWith(entry, [territoryId]) && !meetsWith(entry, [other]) && meetsWith(entry, [territoryId, other]);
  };
  const partnersOf = (entry: GoalStanding, territoryId: TerritoryId): readonly TerritoryId[] =>
    cachedPair(partners, entry.factionId, territoryId, () => {
      // A pair wins by both and by neither alone only when the goal reads both, so only its own ground is tried.
      const ground = goalOf(scenario, entry.factionId) === undefined ? "all" : goalGround(scenario, entry.factionId);
      const read = (id: TerritoryId): boolean => ground === "all" || ground.has(id);
      if (!read(territoryId)) return [];
      return scenario.territories.map(({ id }) => id).filter((id) => read(id) && winsWith(entry, territoryId, id));
    });
  const pairRivals = (territoryId: TerritoryId): readonly GoalStanding[] =>
    nearRivals.filter((entry) => partnersOf(entry, territoryId).length > 0);
  /**
   * The alarm of a rival two steps short or nearer that could take the territory and one other in
   * the same turn, with an army for each, and win by the two together though by neither alone.
   */
  const pairAlarm = (territoryId: TerritoryId): number =>
    Math.max(0, ...pairRivals(territoryId).map((entry) => alarmAt(profile, entry.stepsShort)));
  const ownGround = (territoryId: TerritoryId): boolean => holdersOf(territoryId).includes(factionId);
  return {
    alarmFor: (territoryId) => {
      if (wins(territoryId) || winnersOf(territoryId).length > 0) return profile.victoryAlarm.critical;
      return Math.max(leaderAlarm(territoryId), pairAlarm(territoryId), namedAlarm(territoryId));
    },
    criticalWith: (territoryId) =>
      ownGround(territoryId)
        ? [...new Set(nearRivals.flatMap((entry) => partnersOf(entry, territoryId)))].filter(ownGround)
        : [],
    holdersOf,
    isCritical: (territoryId) => ownGround(territoryId) && winnersOf(territoryId).length > 0,
    leaderAlarm,
    pairRivals,
    winnersOf
  };
}

/** The factions with ground in a territory: its controller, or every side contesting it. */
function holdersIn(state: GameState, territoryId: TerritoryId): readonly FactionId[] {
  const control = state.control[territoryId];
  if (control?.kind === "controlled") return [control.factionId];
  if (control?.kind === "contested") return control.factionIds;
  return [];
}

/** What a territory is worth to the faction before any alarm: its own worth and the rival income it would stop. */
function territoryWorth(
  scenario: Scenario,
  state: GameState,
  factionId: FactionId,
  profile: AiProfile,
  objectives: ReadonlySet<TerritoryId>
): {
  readonly base: (territoryId: TerritoryId) => number;
  readonly deniedShare: (territoryId: TerritoryId) => number;
} {
  const ownWorth = (territoryId: TerritoryId): number => {
    const cities = citiesIn(scenario, territoryId).filter((city) => city.countsForVictory).length;
    return (
      (requireTerritory(scenario, territoryId).countsForVictory ? profile.stakes.territory : 0) +
      cities * profile.stakes.city +
      (objectives.has(territoryId) ? profile.stakes.objective : 0)
    );
  };
  /** `stakes.income`: what stopping a rival's income there is worth; nothing on own or contested ground. */
  const denied = (territoryId: TerritoryId): number => {
    const weight = profile.stakes.income ?? 0;
    const control = state.control[territoryId];
    if (weight === 0 || control?.kind !== "controlled" || control.factionId === factionId) return 0;
    return weight * territoryIncome(scenario, state, territoryId);
  };
  return {
    base: (territoryId) => ownWorth(territoryId) + denied(territoryId),
    deniedShare: (territoryId) => {
      const income = denied(territoryId);
      return income === 0 ? 0 : income / (ownWorth(territoryId) + income);
    }
  };
}

function cached<Key, Value>(cache: Map<Key, Value>, key: Key, compute: () => Value): Value {
  const hit = cache.get(key);
  if (hit !== undefined) return hit;
  const value = compute();
  cache.set(key, value);
  return value;
}

/** A cache keyed by two values, one map inside another, so the keys keep their types. */
function cachedPair<Outer, Inner, Value>(
  cache: Map<Outer, Map<Inner, Value>>,
  outer: Outer,
  inner: Inner,
  compute: () => Value
): Value {
  const row = cached(cache, outer, () => new Map<Inner, Value>());
  return cached(row, inner, compute);
}
