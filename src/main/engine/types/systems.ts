import type { FactionId, GeneralId, GradeId, SeasonId, TerritoryId, TraitId, WeatherId, WeatherZoneId } from "../ids";
import type { TraitEffect, WeatherEffect } from "./effects";
import type { AirBattleRow } from "./outcomes/air";
import type { FactionModifier, SourceCitation } from "./scenario";

/** How hard a grade hits one side. `lossPercent` 100 destroys the side. */
export interface GradeSideEffect {
  readonly demoralized: "none" | "half" | "all";
  /** Share of each army's men lost, in percent: the 10, 20 and 35 steps, or 100. */
  readonly lossPercent: number;
}

/** One entry of the grade catalogue. */
export interface GradeDefinition {
  readonly attacker: GradeSideEffect;
  readonly defender: GradeSideEffect & {
    /** "Defender broken": the weakest defending unit is destroyed. */
    readonly weakestDestroyed: boolean;
  };
  /** Sub-territories that change hands: 0, 1, 2, or the whole territory. */
  readonly ground: 0 | 1 | 2 | "all";
  readonly id: GradeId;
  readonly name: string;
}

/** The named d20 roll modifiers, signed from the attacker's view where it matters. */
export interface D20Modifiers {
  /** An amphibious assault (negative). */
  readonly amphibious: number;
  /** An army at sea attacked by a fleet, from the army's view (negative). Absent: 0. */
  readonly atSeaDefence?: number;
  /** City barricades, for the defender. */
  readonly barricades: number;
  /** Per halving of the odds below 1:1 (positive, subtracted). */
  readonly belowOneToOnePenalty: number;
  /** A fatigued side (negative). */
  readonly fatigued: number;
  /** What one pip of works takes off the attacker's roll (`worksPerTurn`), and the most all pips may take (`worksMax`). */
  readonly worksMax: number;
  readonly worksPerTurn: number;
}

/** The fatigue track, 0 to `demoralizedLevel`. */
export interface FatigueRules {
  /** Units at this level or above count as fatigued. */
  readonly fatiguedLevel: number;
  /** Reaching this level demoralizes the unit. */
  readonly demoralizedLevel: number;
}

/** The d20 battle rules. */
export interface D20Rules {
  /** A unit below this share of its full strength is destroyed. */
  readonly breakUpShare: number;
  readonly factionModifiers: readonly FactionModifier[];
  readonly fatigue: FatigueRules;
  readonly grades: readonly GradeDefinition[];
  readonly modifiers: D20Modifiers;
  /** `table[column][score]`: seven odds columns by 21 modified scores (0 to 20), naming grades. */
  readonly table: readonly (readonly GradeId[])[];
}

/** One weather outcome, with its attack modifier and effects. */
export interface WeatherOutcome {
  readonly attackRoll: number;
  readonly effects: readonly WeatherEffect[];
  readonly id: WeatherId;
  readonly name: string;
}

export interface Season {
  readonly id: SeasonId;
  /** Calendar months (1-12) in the season. Seasons cover the year exactly once. */
  readonly months: readonly number[];
  readonly name: string;
}

/** One row of a zone's seasonal table: rolls up to `upTo` (inclusive) give `outcome`. */
export interface WeatherBand {
  readonly outcome: WeatherId;
  readonly upTo: number;
}

/** A climate zone. Each seasonal table runs from the best weather to the worst, ending at 20. */
export interface WeatherZone {
  readonly coastal: boolean;
  readonly id: WeatherZoneId;
  readonly name: string;
  readonly tables: Readonly<Record<SeasonId, readonly WeatherBand[]>>;
}

export interface WeatherRules {
  readonly outcomes: readonly WeatherOutcome[];
  readonly seasons: readonly Season[];
  readonly zones: readonly WeatherZone[];
}

/**
 * Turns from a start date, each a season (4 a year), a month (12) or half a month (24). Turn
 * 1 is the start; `half` says which half of its month under half-month turns (absent: early).
 */
export interface CalendarRules {
  readonly start: { readonly half?: "early" | "late" | undefined; readonly month: number; readonly year: number };
  readonly turnsPerYear: 4 | 12 | 24;
}

/** The raid roll's outcomes. */
export const raidOutcomes = ["air-eliminated", "nothing-hit", "income-cut", "building-hit"] as const;
export type RaidOutcome = (typeof raidOutcomes)[number];

/** The air module's numbers. */
export interface AirRules {
  /** The air battle's table by score (0 to 20), best for the defender first, ending at 20. */
  readonly battleTable: readonly AirBattleRow[];
  /** Each enemy fighter intercepting a raid takes this (negative) from its roll. */
  readonly interceptRoll: number;
  /** The d20 raid table, best for the defender first, ending at 20. */
  readonly raidTable: readonly { readonly outcome: RaidOutcome; readonly upTo: number }[];
  /** Turns a recon reveal lasts. */
  readonly reconTurns: number;
  /** The most aircraft whose Air Support counts for one side; absent means no cap. */
  readonly supportMax?: number | undefined;
}

/** A general's trait. */
export interface GeneralTrait {
  readonly effects: readonly TraitEffect[];
  readonly id: TraitId;
  readonly name: string;
}

/** One named commander. A faction's roster is its generals in scenario order. */
/** How generals come back. */
export interface GeneralRules {
  /** A general whose army is destroyed or routed dies on a d20 roll at or under this; 0, never. */
  readonly deathRoll: number;
  /** Turns from the turn a general dies or is sacked to the turn his replacement starts in the faction's capital (1: the next). */
  readonly replacementTurns: number;
}

export interface GeneralDefinition {
  readonly factionId: FactionId;
  readonly id: GeneralId;
  readonly name: string;
  readonly sources: readonly SourceCitation[];
  readonly traitId: TraitId;
}

/**
 * How much of what Recruit orders leave a computer player spends on Build orders. It
 * builds only where a sub-territory's queue is empty.
 */
export interface AiBuildBudget {
  /** New items one sub-territory with an empty queue may take in a turn. */
  readonly itemsPerEmptyQueue: number;
  /** Build orders a turn, so a rich treasury does not vanish into queues at once. */
  readonly maxOrdersPerTurn: number;
  /** Share of each resource left after this turn's Recruit orders that builds may spend. */
  readonly spendShare: number;
  /**
   * Share of each resource that builds cost which the Recruit planner leaves unspent. It
   * leaves at least the price of the development item it saves for (`developmentProjects`).
   */
  readonly reserveShare: number;
  /**
   * Development items (Farms, Mines, Industry) the faction keeps in its queues. While it has
   * fewer, Recruit orders leave the best one's price and Build orders buy it first.
   */
  readonly developmentProjects: number;
  /** The most of a resource's balance the saved-for development item may take; above it, Recruit orders come first. */
  readonly developmentShare: number;
}

/** A computer player's weights for one faction. The strategy logic stays in code. */
export interface AiProfile {
  /** `hold`: never attacks; its units move only within ground it controls (`ai/stance.ts`). Absent means fight. */
  readonly stance?: "fight" | "hold";
  /** With `hold`: the hold ends from `turn` on, or (`attacked`) once the side has fought any other. Absent: never. */
  readonly holdUntil?: { readonly turn?: number; readonly attacked?: boolean };
  /** The Build budget; required with an economy module. */
  readonly builds?: AiBuildBudget;
  readonly computer: {
    readonly approachObjective: number;
    readonly bouncedLastTurn: number;
    readonly caution: number;
    readonly demoralizedShare: number;
    readonly enemyLoss: number;
    readonly ownLoss: number;
  };
  readonly offensive: {
    readonly focus: number;
    readonly oddsTieBreak: number;
    readonly reach: number;
    readonly stallCap: number;
    readonly stallStep: number;
    readonly staging: number;
    /** Cost per point of attack value sent into an attack on defended ground; absent means 0. */
    readonly thrift?: number | undefined;
  };
  readonly air: {
    /** The least chance that an attack's Air Support applies after the air battle, for aircraft to fly it. */
    readonly supportChance: number;
  };
  readonly recruits: {
    /** How much each turn until a unit can fight lowers its worth: it is divided by one plus this for each turn. */
    readonly delayDrag: number;
    /** Own units that can fight for each support unit (`cannot-attack-alone`), at least. */
    readonly fightersPerSupport: number;
    /** At this chance or more that a rival near victory takes a site, units that train in one turn come first there. */
    readonly quickTakeChance: number;
    /** Turns of upkeep counted in a unit's price, and of income and upkeep in what the faction can spend. */
    readonly upkeepHorizon: number;
    /** Turns of upkeep, at today's income, that Recruit orders leave in stock. */
    readonly upkeepTurns: number;
    /** Aircraft recruited a turn, at most; absent means 1. */
    readonly aircraftPerTurn?: number | undefined;
    /** Units that can fight, on the map and in training, at which it recruits nothing more; absent means no limit. */
    readonly maxUnits?: number | undefined;
    /** Trucks recruited a turn, at most; absent means 1. */
    readonly trucksPerTurn?: number | undefined;
    /** What each unit type's worth is multiplied by; 0 is never recruited, and a type not listed counts in full. */
    readonly typeWorth?: Readonly<Record<string, number>> | undefined;
    /** The share of its worth a type loses as the force already holds it (`unitWorth.ts`); absent means 0. */
    readonly variety?: number | undefined;
  };
  readonly stakes: {
    readonly city: number;
    /** Per point of income that taking any ground of a rival's territory stops; absent means 0. */
    readonly income?: number | undefined;
    readonly objective: number;
    readonly territory: number;
  };
  /**
   * `steps` and `perStep` raise the stakes of a rival's territories as it nears victory, so the
   * faction attacks the leader. `critical` raises, by stake times (1 + critical), a territory whose
   * change of hands alone would decide the game: ground, whoever holds it, that a rival in
   * reach or the faction itself would win by taking.
   */
  readonly victoryAlarm: {
    readonly critical: number;
    readonly perStep: number;
    /** The least share of own losses and of the danger at home that count when attacking a rival near victory. */
    readonly riskFloor: number;
    /** A rival this many steps short of victory, or fewer, is spent against at once (`ai/alarm.ts`). */
    readonly spendSteps: number;
    readonly steps: number;
  };
  /**
   * When to Withdraw from contested ground, by the chance (from the engine's odds for
   * the standing battle) that the enemy takes the territory whole this turn. `lastStandTakeChance`
   * applies to the faction's seat, its last objective and a victory-critical territory.
   */
  readonly withdraw: { readonly hopelessTakeChance: number; readonly lastStandTakeChance: number };
}

/** Computer players' data. */
export interface AiRules {
  /** The profile each faction plays, keyed by faction id: its own, with its seat's persona merged over it at load. */
  readonly profiles: Readonly<Record<FactionId, AiProfile>>;
  /** The persona each faction plays, for the simulation harness to report; absent where none is given. */
  readonly seats?: Readonly<Record<FactionId, string>>;
  /** Diplomacy: how the computer players weigh treaties, draft them and keep or break their word. Absent: they make no treaties of their own and mark by the plain stand-in rule. */
  readonly diplomacy?: AiDiplomacyRules;
}

/** What one faction wants and fears in treaties (`ai.diplomacy.factions`): numbers and ids from the scenario, a plain line for screens. */
export interface AiMotives {
  /** How much it fears each side: 0 (not at all) to 1 (a great deal). */
  readonly fears: readonly { readonly faction: FactionId; readonly weight: number }[];
  /** A plain one-line outlook for screens, with no ids. */
  readonly outlook: string;
  /** How hard it marks down treaties that help the leader, 0 to 1. */
  readonly opposeLeader: number;
  /** A side it leans on: it values pacts and trade with it more. */
  readonly patron?: FactionId | undefined;
  /** How short of money it is, 0 to 1: money it gives costs more, money it gets is worth more. */
  readonly treasuryNeed: number;
  readonly temperament: {
    /** How readily it hedges or lies about its plans, 0 to 1 (read by the chat engine). */
    readonly deception: number;
    /** How truthfully it explains what it has already done, 0 to 1 (read by the chat engine). */
    readonly candour: number;
    /** The profit, in Funds, it asks before it signs. */
    readonly margin: number;
    /** What it must gain, beyond the trust it loses, before it breaks its word. */
    readonly breakThreshold: number;
    /** How much it values a promise made to it against a gain it can count: 0.5 to 1.5. */
    readonly promises: number;
  };
  /** Ground it covets, and what each is worth to it in Funds. Its objectives not listed here count at `ai.diplomacy.scorer.objectiveWant`. */
  readonly wants: readonly { readonly territory: TerritoryId; readonly value: number }[];
}

/** Diplomacy, the computer players' data: shared numbers, then each faction's motives. */
export interface AiDiplomacyRules {
  /** Cut-offs for the computer players' treaty choices; any left out takes its default. */
  readonly thresholds?: Partial<AiThresholds>;
  readonly breaks: {
    /** Turns before the first break at which a break costs extra; `earlyBonus` is added to what a break must gain. */
    readonly earlyBonus: number;
    readonly earlyTurns: number;
    /** Turns of trust loss counted against a break. */
    readonly horizon: number;
    /** Staying is given notice for (a clean way out) when its score is this low or lower. */
    readonly noticeBelow: number;
    /** The least chance a battle is won that a break counts on: the odds of a break's gain are the attackers' share of strength, never below this. */
    readonly oddsFloor: number;
    /** Funds one point of trust is worth for each turn of the horizon. */
    readonly trustPrice: number;
  };
  readonly drafting: {
    /** Turns a refused proposal to the same side is not made again. */
    readonly cooldown: number;
    /** Turns a treaty it drafts stays in force. */
    readonly lifetime: number;
    /** How many of the most promising sides it weighs a treaty with each turn: friends and neighbours first. */
    readonly partners: number;
    /** The least score every computer party must give a draft for it to be sent (above the close-call band). */
    readonly minScore: number;
    /** New drafts one computer side makes in a turn, at most. */
    readonly perTurn: number;
    /** Funds a turn it offers as a subsidy when it draws a friend close. */
    readonly subsidy: number;
  };
  readonly factions: Readonly<Record<FactionId, AiMotives>>;
  readonly leader: {
    /** Extra coldness added to a side that is the aim of a draft, as a bonus to pacts against the leader. */
    readonly aimed: number;
    /** Points off any treaty with the leader as a party, at full strength. */
    readonly coldness: number;
    /** Share of the leader's gain from a treaty that is marked down, at full strength. */
    readonly gain: number;
    /** The lead over second place, as a share of the victory threshold, at which the brake is at full strength. */
    readonly full: number;
    /** The lead over second place, as a share of the victory threshold, at which the brake begins. */
    readonly margin: number;
  };
  readonly scorer: {
    /** Treaty money it gives costs this much more at full need. */
    readonly needBoost: number;
    /** The price table's promise weight (a share of the threat a promise covers a turn at full trust), for this scenario. */
    readonly promiseWeight: number;
    /** Added to a treaty that has its patron as a party. */
    readonly patronBonus: number;
    /** Funds a turn one promise of an army to a pact is worth per other member. */
    readonly pactValue: number;
    /** A treaty with a side at war with it is marked down by this. */
    readonly warPenalty: number;
    /** What a passage to it is worth a turn. */
    readonly passageUse: number;
    /** A coalition's shared sight, per turn. */
    readonly visionValue: number;
    /** What carrying out a promised attack costs it. */
    readonly jointCost: number;
    /** What the value of a want is for an objective the faction does not list. */
    readonly objectiveWant: number;
    /** Funds a turn a unit next to ground threatens. */
    readonly unitThreat: number;
    /** The share of a neighbour's income a turn it gives up by promising not to attack. */
    readonly temptation: number;
    /** Added to the score of a veto (a promise to a side it will not trust, a treaty that would fail). */
    readonly veto: number;
    /** Turns that count when valuing flows: a treaty's turns are capped at this. */
    readonly horizon: number;
    /** A score this close to zero is decided by a seeded roll. */
    readonly closeCall: number;
    /** Cost of an attack it is paid to make, per unit of strength it must beat. */
    readonly actionCost: number;
    /** A promiser's breaks in the public ledger each take this share of its promises' worth, up to `riskCap`. */
    readonly riskPerBreak: number;
    readonly riskCap: number;
  };
  readonly ultimatum: {
    /** Funds a war costs it before anything is at stake. */
    readonly warBase: number;
    /** Turns of ledger memory: each ultimatum from the same side in these turns that it yielded to raises the price of yielding. */
    readonly repeatTurns: number;
    /** Funds added for each ultimatum it already yielded to. */
    readonly repeatPenalty: number;
    /** Turns between ultimatums it sends, and the first turn it may. */
    readonly every: number;
    readonly firstTurn: number;
    /** The least strength ratio of its force near the target to the target's, to send an ultimatum. */
    readonly minRatio: number;
    /** The most a threat is ever believed, 0 to 1, however strong the force. */
    readonly credibilityCap: number;
    /** Force ratio on the named ground (its force against what stands there, in thousands of men, at least 1) at which a threat is half as believed as the cap. */
    readonly forceScale: number;
    /** After this many yes answers to the same side in the window, it refuses its demands outright. */
    readonly refuseAfter: number;
  };
}

/** The cut-offs the computer players' treaty choices turn on (`ai.diplomacy.thresholds`). */
export interface AiThresholds {
  /** Trust below which another side counts as cold toward it. */
  readonly coldTrust: number;
  /** Hostility at or above which a side counts as an enemy. */
  readonly enemyLevel: number;
  /** Fear at or above which it seeks peace. */
  readonly fearLevel: number;
  /** Trust at or above which another side counts as a friend. */
  readonly friendTrust: number;
  /** Hostility at or above which it asks for passage through the holder's ground. */
  readonly hatedLevel: number;
  /** Chance each turn that it weighs trading an item. */
  readonly tradeItemOdds: number;
  /** The most of one resource a drafted treaty asks or offers. */
  readonly transferCap: number;
  /** Chance each turn that a drafted ultimatum is sent. */
  readonly ultimatumOdds: number;
  /** Trust at or above which another side counts as warm toward it. */
  readonly warmTrust: number;
}
