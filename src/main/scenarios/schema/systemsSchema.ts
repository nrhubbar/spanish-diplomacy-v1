import { z } from "zod";
import {
  basisShape,
  citationSchema,
  factionModifierSchema,
  markerEntry,
  positiveWholeSchema,
  shareSchema,
  slugSchema,
  textSchema,
  typedEntry,
  wholeSchema
} from "./coreSchema.ts";

/**
 * systems with their own blocks: the d20 battle rules, weather, the calendar, air,
 * generals, and the computer players' profiles. Literal lists must equal their copies in
 * `engine/types` (a unit test checks).
 */

const signedRoll = z.number().int();
const lossPercentSchema = z
  .union([z.literal(0), z.literal(10), z.literal(20), z.literal(35), z.literal(100)])
  .meta({ description: "Share of each army's men lost, in percent: 0, the 10, 20 and 35 steps, or 100 (destroyed)." });
const demoralizedSchema = z.enum(["none", "half", "all"]);

const gradeSchema = z.strictObject({
  id: slugSchema,
  name: textSchema,
  attacker: z.strictObject({ lossPercent: lossPercentSchema, demoralized: demoralizedSchema }),
  defender: z.strictObject({
    lossPercent: lossPercentSchema,
    demoralized: demoralizedSchema,
    weakestDestroyed: z.boolean().default(false)
  }),
  ground: z
    .union([z.literal(0), z.literal(1), z.literal(2), z.literal("all")])
    .meta({ description: "P4: sub-territories that change hands." })
});

export const d20Schema = z
  .strictObject({
    grades: z.array(gradeSchema).min(1).meta({ description: "D2: the grade catalogue." }),
    table: z
      .array(z.array(slugSchema).length(21).meta({ description: "Grade ids for modified scores 0 to 20." }))
      .length(7)
      .meta({ description: "D1: seven odds columns (below 1:1, then 1:1 to 6:1) by 21 modified scores." }),
    modifiers: z.strictObject({
      worksPerTurn: positiveWholeSchema,
      worksMax: positiveWholeSchema,
      belowOneToOnePenalty: wholeSchema,
      barricades: wholeSchema,
      fatigued: signedRoll.nonpositive(),
      amphibious: signedRoll.nonpositive(),
      atSeaDefence: signedRoll.nonpositive().optional().meta({
        description:
          "The roll change for an army at sea when a fleet of a faction at war with it attacks it there, from the army's view (negative). Absent: 0."
      })
    }),
    fatigue: z.strictObject({ fatiguedLevel: positiveWholeSchema, demoralizedLevel: positiveWholeSchema }),
    breakUpShare: shareSchema.meta({ description: "D6: a unit below this share of its full strength is destroyed." }),
    factionModifiers: z
      .array(factionModifierSchema)
      .default([])
      .meta({ description: "Named roll modifiers for particular factions." }),
    ...basisShape
  })
  .meta({ description: "The d20 battle rules." });

const monthSchema = z.number().int().min(1).max(12);

export const weatherEffectSchema = z.discriminatedUnion("@type", [
  markerEntry("blocks-digging-in"),
  markerEntry("grounds-aircraft"),
  typedEntry("movement-penalty", { amount: positiveWholeSchema }),
  typedEntry("frostbite", { share: shareSchema }),
  typedEntry("closes-sea", { months: z.array(monthSchema).min(1) })
]);

const bandSchema = z.strictObject({ outcome: slugSchema, upTo: z.number().int().min(1).max(20) });

export const weatherSchema = z
  .strictObject({
    outcomes: z.array(
      z.strictObject({
        id: slugSchema,
        name: textSchema,
        attackRoll: signedRoll.nonpositive(),
        effects: z.array(weatherEffectSchema).default([])
      })
    ),
    seasons: z.array(z.strictObject({ id: slugSchema, name: textSchema, months: z.array(monthSchema).min(1) })).min(1),
    zones: z
      .array(
        z.strictObject({
          id: slugSchema,
          name: textSchema,
          coastal: z.boolean(),
          tables: z
            .record(slugSchema, z.array(bandSchema).min(1))
            .meta({ description: "Per season: bands from the best weather to the worst, the last ending at 20." })
        })
      )
      .min(1),
    ...basisShape
  })
  .meta({ description: "T2: one d20 roll a turn, read against each zone's seasonal table." });

/** The turn lengths the calendar knows: a season (4 a year), a month (12) or half a month (24). */
export const turnsPerYearValues = [4, 12, 24] as const;

export const calendarSchema = z.strictObject({
  start: z
    .strictObject({
      year: z.number().int(),
      month: monthSchema,
      half: z
        .enum(["early", "late"])
        .optional()
        .meta({ description: "With half-month turns, the half of the month turn 1 falls in. Absent: early." })
    })
    .meta({
      description: "Turn 1. With season turns, the month a season starts in (December, March, June or September)."
    }),
  turnsPerYear: z.literal(turnsPerYearValues).meta({
    description:
      'How long a turn is: 24, half a month ("Late July 1936"); 12, a month ("July 1936"); 4, a season ("Autumn 1936").'
  }),
  ...basisShape
});

export const raidOutcomeSchema = z.enum(["air-eliminated", "nothing-hit", "income-cut", "building-hit"]);

export const airSchema = z.strictObject({
  battleTable: z
    .array(
      z.strictObject({
        aircraftLost: z
          .strictObject({ attacker: wholeSchema, defender: wholeSchema })
          .meta({ description: "How many aircraft over the battle each side loses, at most as many as it has there." }),
        name: textSchema,
        support: z
          .enum(["attacker", "defender", "none"])
          .meta({ description: "Whose Air Support applies; the other side's does not." }),
        upTo: z.number().int().min(0).max(20)
      })
    )
    .min(1)
    .meta({
      description:
        "R11: what an air battle's score (0 to 20, higher better for the attacker) gives: whose Air Support applies, and the aircraft each side loses."
    }),
  raidTable: z.array(z.strictObject({ outcome: raidOutcomeSchema, upTo: z.number().int().min(1).max(20) })).min(1),
  interceptRoll: signedRoll.negative(),
  reconTurns: positiveWholeSchema,
  supportMax: positiveWholeSchema.optional().meta({
    description: "R11: the most aircraft whose Air Support counts for one side of a battle; absent means no cap."
  }),
  ...basisShape
});

export const traitEffectSchema = z.discriminatedUnion("@type", [
  typedEntry("roll-modifier", { role: z.enum(["attack", "defence"]), roll: signedRoll }),
  markerEntry("no-rally")
]);

/** How many generals each faction's roster holds (3 to 12). */
export const rosterSize = { max: 12, min: 3 } as const;

export const generalsSchema = z.strictObject({
  traits: z.array(z.strictObject({ id: slugSchema, name: textSchema, effects: z.array(traitEffectSchema).min(1) })),
  roster: z
    .array(
      z.strictObject({
        id: slugSchema,
        name: textSchema,
        factionId: slugSchema,
        trait: slugSchema,
        sources: z.array(citationSchema).default([])
      })
    )
    .min(rosterSize.min)
    .meta({
      description: `U5: each faction's commanders in roster order, ${String(rosterSize.min)} to ${String(rosterSize.max)} per faction (L21).`
    }),
  deathRoll: z
    .number()
    .int()
    .min(0)
    .max(20)
    .default(0)
    .meta({ description: "A general whose army is destroyed or routed dies on a d20 at or under this; 0, never." }),
  replacementTurns: positiveWholeSchema.default(1).meta({
    description:
      "D7: turns from the turn a general dies or is sacked to the turn the next one on the roster starts in the faction's capital: 1, the next turn."
  }),
  ...basisShape
});

const weight = z.number();
const nonNegativeSchema = z.number().min(0);

const stanceSchema = z.enum(["fight", "hold"]).optional().meta({
  description:
    "hold: never attacks. Its units move only within ground it controls; it flies no raids, and Air Support only over ground it controls. Absent means fight."
});

const holdUntilSchema = z
  .strictObject({
    turn: positiveWholeSchema.optional().meta({ description: "From this turn on the side fights." }),
    attacked: z
      .boolean()
      .optional()
      .meta({ description: "true: the side fights once it has fought a battle with any other side." })
  })
  .optional()
  .meta({
    description:
      "With stance hold: when the hold ends. Absent: it never ends. With both fields, whichever comes first ends it."
  });

const computerSchema = z.strictObject({
  approachObjective: weight,
  bouncedLastTurn: weight,
  caution: weight,
  demoralizedShare: weight,
  enemyLoss: weight,
  ownLoss: weight
});
const offensiveSchema = z.strictObject({
  reach: positiveWholeSchema,
  oddsTieBreak: weight,
  staging: weight,
  focus: weight,
  stallStep: weight,
  stallCap: wholeSchema,
  thrift: nonNegativeSchema.optional().meta({
    description:
      "Cost per point of attack value sent into an attack on defended ground, so the least force that still scores best goes. Absent: 0."
  })
});
const aiAirSchema = z.strictObject({
  supportChance: shareSchema.meta({
    description:
      "R11: the least chance that an attack's Air Support applies after the air battle, for aircraft to fly it."
  })
});
const stakesSchema = z.strictObject({
  city: weight,
  objective: weight,
  territory: weight,
  income: nonNegativeSchema.optional().meta({
    description:
      "Added to the stake of a territory a rival holds whole, per point of income a turn it pays the rival (every resource alike), which any ground taken there stops. Absent: 0."
  })
});
const recruitsSchema = z.strictObject({
  delayDrag: weight.meta({
    description:
      "How much each turn until a unit can fight lowers its worth: it is divided by one plus this for each turn."
  }),
  fightersPerSupport: positiveWholeSchema.meta({
    description: "Own units that can fight for each support unit (cannot-attack-alone), at least."
  }),
  quickTakeChance: shareSchema.meta({
    description:
      "At this chance or more that a rival near victory takes a site, units that train in one turn come first there."
  }),
  upkeepHorizon: positiveWholeSchema.meta({
    description:
      "Turns of upkeep counted in a unit's price, and of income and upkeep in what the faction can spend on recruits."
  }),
  upkeepTurns: positiveWholeSchema.meta({
    description:
      "Turns of upkeep the Recruit orders leave in stock, at today's income, for what the unit types' upkeep takes."
  }),
  aircraftPerTurn: wholeSchema.optional().meta({ description: "Aircraft recruited a turn, at most. Absent: 1." }),
  maxUnits: wholeSchema.optional().meta({
    description:
      "Units that can fight, on the map and in training, at which the faction recruits nothing more of any type; it still replenishes. Absent: no limit."
  }),
  trucksPerTurn: wholeSchema
    .optional()
    .meta({ description: "Transport units that cannot fight recruited a turn, at most. Absent: 1." }),
  typeWorth: z.record(slugSchema, nonNegativeSchema).optional().meta({
    description:
      "What a unit type's worth is multiplied by, per type id; 0 is never recruited. A type not listed, and all of them when absent: 1."
  }),
  variety: shareSchema.optional().meta({
    description:
      "The share of its worth a unit type loses as the faction's force already holds it: half of this share at an even split of the force over the types, nearing all of it beyond. Absent: 0."
  })
});
const alarmSchema = z.strictObject({
  critical: weight,
  perStep: weight,
  riskFloor: shareSchema.meta({
    description:
      "The least share of own losses and of the danger at home that count when attacking a rival near victory."
  }),
  spendSteps: wholeSchema.meta({
    description:
      "At this many steps or fewer short of victory, a rival makes the faction spend without a Build reserve, and on the quickest units where they can reach it."
  }),
  steps: wholeSchema
});
const withdrawSchema = z.strictObject({ hopelessTakeChance: shareSchema, lastStandTakeChance: shareSchema });
const buildsSchema = z.strictObject({
  spendShare: shareSchema.meta({
    description: "Share of each resource left after Recruit orders that builds may spend."
  }),
  reserveShare: shareSchema.meta({
    description:
      "M5: share of each resource that builds cost which Recruit orders leave unspent; at least the price of the development item saved for."
  }),
  developmentShare: shareSchema.meta({
    description:
      "M5: the most of a resource's balance the saved-for development item may take; above it, Recruit orders come first."
  }),
  developmentProjects: wholeSchema.meta({
    description:
      "M5: development items the faction keeps queued. While it has fewer, Recruit orders leave the best one's price and Build orders buy it first."
  }),
  maxOrdersPerTurn: wholeSchema.meta({ description: "Build orders a turn." }),
  itemsPerEmptyQueue: positiveWholeSchema.meta({
    description: "New items a sub-territory with an empty queue may take in a turn."
  })
});

/** One computer player's weights. The loader also reads a seat's persona against it, merged over the faction's own profile. */
export const aiProfileSchema = z.strictObject({
  stance: stanceSchema,
  holdUntil: holdUntilSchema,
  computer: computerSchema,
  offensive: offensiveSchema,
  air: aiAirSchema,
  stakes: stakesSchema,
  recruits: recruitsSchema,
  victoryAlarm: alarmSchema,
  withdraw: withdrawSchema,
  builds: buildsSchema
    .optional()
    .meta({ description: "EB-15: the computer player's Build budget. Required with an economy module (L27)." })
});

/** Any part of a profile: the fields a persona changes. */
const aiOverridesSchema = z.strictObject({
  stance: stanceSchema,
  holdUntil: holdUntilSchema,
  computer: computerSchema.partial().optional(),
  offensive: offensiveSchema.partial().optional(),
  air: aiAirSchema.partial().optional(),
  stakes: stakesSchema.partial().optional(),
  recruits: recruitsSchema.partial().optional(),
  victoryAlarm: alarmSchema.partial().optional(),
  withdraw: withdrawSchema.partial().optional(),
  builds: buildsSchema.partial().optional()
});

const unit = z.number().min(0).max(1);
const points = z.number().min(0).max(1000);

/** Diplomacy: one faction's motives. Ids are checked by the loader against the scenario's own. */
const aiMotivesSchema = z.strictObject({
  outlook: textSchema.meta({
    description: "A plain one-line outlook for screens, with no ids: 'wary of France, hungry for Silesia'."
  }),
  wants: z
    .array(z.strictObject({ territory: slugSchema, value: points }))
    .default([])
    .meta({
      description:
        "Ground it covets and what each is worth to it in Funds. Its objectives not listed count at scorer.objectiveWant."
    }),
  fears: z
    .array(z.strictObject({ faction: slugSchema, weight: unit }))
    .default([])
    .meta({ description: "How much it fears each side, 0 to 1." }),
  patron: slugSchema.optional().meta({ description: "A side it leans on." }),
  opposeLeader: unit.meta({ description: "How hard it marks down treaties that help the leader, 0 to 1." }),
  treasuryNeed: unit.meta({ description: "How short of money it is, 0 to 1." }),
  temperament: z.strictObject({
    promises: z
      .number()
      .min(0.25)
      .max(2)
      .meta({ description: "How much it values a promise made to it against a gain it can count (1 is even)." }),
    margin: points.meta({ description: "Funds of profit it asks before it signs." }),
    breakThreshold: points.meta({ description: "What a break must gain beyond the trust it costs." }),
    deception: unit.meta({ description: "How readily it hedges or lies about its plans (read by the chat engine)." }),
    candour: unit.meta({
      description: "How truthfully it explains what it has already done (read by the chat engine)."
    })
  })
});

/** Diplomacy: the cut-offs the computer players' treaty choices turn on; each has a default. */
const aiThresholdsSchema = z.strictObject({
  friendTrust: z.number().min(0).max(100).optional().meta({
    description: "Trust at or above which it counts another side a friend when drafting (default 55)."
  }),
  coldTrust: z.number().min(0).max(100).optional().meta({
    description: "Trust below which it counts another side hostile (default 35)."
  }),
  warmTrust: z.number().min(0).max(100).optional().meta({
    description: "Trust at or above which it counts another side warm toward it (default 65)."
  }),
  fearLevel: unit.optional().meta({
    description: "Fear of a side at or above which it seeks peace with it (default 0.3)."
  }),
  hatedLevel: unit.optional().meta({
    description:
      "Hostility toward a holder at or above which it asks for passage through that holder's ground (default 0.5)."
  }),
  enemyLevel: unit.optional().meta({
    description:
      "Hostility at or above which a side counts as an enemy for crises and pacts (default 0.7). Hostility is only ever 1 (at war or rival), 0.7, 0.3, -0.3 or -0.5, so a level above 0.7 means trust alone never makes an enemy."
  }),
  ultimatumOdds: unit.optional().meta({
    description: "Chance each turn that a drafted ultimatum is sent along with its other proposals (default 0.35)."
  }),
  tradeItemOdds: unit.optional().meta({
    description: "Chance each turn that it weighs trading an item (default 0.25)."
  }),
  transferCap: positiveWholeSchema.optional().meta({
    description: "The most of one resource a drafted treaty asks or offers, whatever the scenario's limit (default 30)."
  })
});

/** Diplomacy: the computer players' treaty data. */
export const aiDiplomacySchema = z
  .strictObject({
    scorer: z.strictObject({
      closeCall: points.meta({ description: "A score this close to zero is decided by a seeded roll." }),
      needBoost: z
        .number()
        .min(0)
        .max(5)
        .meta({ description: "Money it gives costs this much more at full treasury need." }),
      promiseWeight: unit.meta({
        description:
          "The price table's promise weight: the share of the threat a promise covers each turn at full trust."
      }),
      patronBonus: points.meta({ description: "Added to a treaty that has the faction's patron as a party." }),
      objectiveWant: points.meta({
        description: "What an objective territory is worth to it when its motives do not list it."
      }),
      passageUse: points.meta({ description: "What a passage given to it is worth each turn." }),
      unitThreat: points.meta({ description: "Funds a turn one unit next to ground threatens." }),
      temptation: unit.meta({
        description: "Share of a neighbour's income a turn it gives up by promising not to attack."
      }),
      pactValue: points.meta({ description: "What a pact is worth a turn for each other member." }),
      visionValue: points.meta({ description: "A coalition's shared sight, a turn." }),
      warPenalty: points.meta({ description: "A treaty with a side at war with it is marked down by this." }),
      jointCost: points.meta({ description: "What carrying out a promised attack costs it." }),
      actionCost: points.meta({
        description: "Cost of an attack it is paid to make, for each thousand men of the defence it must beat."
      }),
      riskPerBreak: unit.meta({
        description: "Each break by a promiser in the public ledger takes this share of its promises' worth."
      }),
      riskCap: unit.meta({ description: "The most share of a promise's worth that breaks take away." }),
      veto: points.meta({
        description:
          "Marked off a treaty it will not sign whatever it pays: a promise from a side it distrusts, a gift above the cap."
      }),
      horizon: positiveWholeSchema
        .max(30)
        .meta({ description: "Turns that count when valuing what a treaty pays or costs each turn." })
    }),
    leader: z.strictObject({
      margin: unit.meta({
        description:
          "The lead over second place, as a share of the victory threshold, at which the leader brake begins."
      }),
      full: unit.meta({ description: "The lead at which the brake is at full strength." }),
      gain: unit.meta({
        description: "Share of the leader's gain from a treaty that is marked down, at full strength."
      }),
      coldness: points.meta({ description: "Points off any treaty that has the leader as a party, at full strength." }),
      aimed: points.meta({
        description: "Points added to an attack on the leader's ground in a joint attack, at full strength."
      })
    }),
    breaks: z.strictObject({
      trustPrice: points.meta({ description: "Funds one point of trust is worth for each turn of the horizon." }),
      horizon: positiveWholeSchema.max(30).meta({ description: "Turns of lost trust counted against a break." }),
      earlyTurns: wholeSchema.max(30).meta({ description: "Before this turn a break costs extra." }),
      earlyBonus: points.meta({ description: "Extra a break must gain before the early turn." }),
      noticeBelow: z
        .number()
        .min(-1000)
        .max(1000)
        .meta({ description: "An agreement it scores this low or lower is ended with notice, the clean way out." }),
      oddsFloor: unit.meta({ description: "The least chance of winning a break counts on." })
    }),
    drafting: z.strictObject({
      perTurn: positiveWholeSchema
        .max(4)
        .meta({ description: "New drafts one computer side makes in a turn, at most." }),
      cooldown: positiveWholeSchema
        .max(20)
        .meta({ description: "Turns a refused proposal to the same side is not made again." }),
      lifetime: positiveWholeSchema.max(99).meta({ description: "Turns a treaty it drafts stays in force." }),
      partners: positiveWholeSchema.max(30).meta({
        description:
          "How many of the most promising sides it weighs a treaty with each turn: friends and neighbours first."
      }),
      minScore: points.meta({
        description: "The least score every computer party must give a draft for it to be sent."
      }),
      subsidy: points.meta({ description: "Funds a turn it offers as a subsidy to draw a friend close." })
    }),
    ultimatum: z.strictObject({
      warBase: points.meta({ description: "Funds a war costs it before anything is at stake." }),
      repeatTurns: positiveWholeSchema
        .max(30)
        .meta({ description: "Turns of the public ledger counted for repeated demands." }),
      repeatPenalty: points.meta({
        description: "Funds added to the price of yielding for each ultimatum from the same side it already yielded to."
      }),
      every: positiveWholeSchema.max(30).meta({ description: "Turns between ultimatums it sends." }),
      firstTurn: positiveWholeSchema.max(30).meta({ description: "The first turn it may send one." }),
      minRatio: z
        .number()
        .min(0)
        .max(20)
        .meta({ description: "The least ratio of its force near the target to the target's, to send an ultimatum." }),
      credibilityCap: unit.meta({ description: "The most a threat is ever believed, however strong the force." }),
      forceScale: z.number().min(0.1).max(20).meta({
        description: "Force ratio on the named ground at which a threat is believed half as much as the cap."
      }),
      refuseAfter: positiveWholeSchema.max(30).meta({
        description:
          "After this many yes answers to the same side in the window, it refuses that side's demands outright."
      })
    }),
    factions: z
      .record(slugSchema, aiMotivesSchema)
      .meta({ description: "One entry per faction, keyed by faction id." }),
    thresholds: aiThresholdsSchema.optional().meta({
      description: "Cut-offs the computer players' treaty choices turn on. Absent, or any number left out: the default."
    }),
    ...basisShape
  })
  .meta({ description: "M5 Diplomacy: how the computer players weigh, draft, keep and break treaties." });

export const aiSchema = z
  .strictObject({
    profiles: z
      .record(slugSchema, aiProfileSchema)
      .meta({ description: "E7: one profile per faction, keyed by faction id (L23)." }),
    personas: z
      .record(
        slugSchema,
        z.strictObject({
          name: textSchema,
          note: textSchema.optional().meta({ description: "What the persona plays for, in a sentence." }),
          overrides: aiOverridesSchema.meta({
            description: "The profile fields the persona changes; it keeps every other field of its seat's own profile."
          })
        })
      )
      .optional()
      .meta({ description: "Strategies a computer player may be given to play, for the simulation harness (L30)." }),
    diplomacy: aiDiplomacySchema.optional().meta({
      description:
        "M5 Diplomacy: the computer players' treaty motives and numbers. Absent: they make no treaties of their own."
    }),
    seats: z.record(slugSchema, slugSchema).optional().meta({
      description: "The persona each faction plays, by faction id; a faction not named plays its own profile (L30)."
    }),
    ...basisShape
  })
  .meta({ description: "E7: the computer players' weights per faction." });
