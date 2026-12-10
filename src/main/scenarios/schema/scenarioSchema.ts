import { z } from "zod";
import {
  basisShape,
  cityShape,
  combatSchema,
  connectionSchema,
  factionShape,
  positiveWholeSchema,
  resourcesSchema,
  slugSchema,
  sourceSchema,
  territoryShape,
  textSchema,
  themeSchema,
  unitSchema,
  victoryShareShape
} from "./coreSchema.ts";
import {
  buildingSchema,
  developmentSchema,
  improvementsSchema,
  linkModifierRuleSchema,
  linkProjectsSchema,
  linkSchema,
  modularUnitTypeSchema,
  movementSchema,
  recruitmentSchema,
  upkeepSchema,
  rulesSchema,
  subTerritoryBordersSchema,
  subTerritorySchema
} from "./modularSchema.ts";
import { diplomacySchema } from "./diplomacySchema.ts";
import { manifestConditionSchema, manifestSchema } from "./manifestSchema.ts";
import { voicesSchema } from "./voicesSchema.ts";
import { aiSchema, airSchema, calendarSchema, d20Schema, generalsSchema, weatherSchema } from "./systemsSchema.ts";

/**
 * Scenario package schema (spec version 2). These files are the single source of truth for the
 * published `scenario.schema.json`; they import nothing but zod so the schema generator can
 * run them directly under Node.
 */

/** Each side's goal, in the condition language of Manifest requirements. */
const goalSchema = z
  .strictObject({
    requires: z
      .array(manifestConditionSchema)
      .min(1)
      .meta({ description: "Every condition must hold at the end of a turn for the goal to hold." }),
    ends: z.boolean().meta({
      description:
        "true: the game ends at the end of the first turn the goal holds. false (survive, hold out): it never ends the game, but its side wins with the others if it holds when the game ends."
    })
  })
  .meta({ description: "A side's goal." });

const victorySchema = z
  .strictObject({
    ...victoryShareShape,
    endTurn: positiveWholeSchema.optional().meta({
      description:
        "The game ends after this turn at the latest. Every side whose goal holds then wins; nobody may (a draw)."
    }),
    goals: z.record(slugSchema, goalSchema).optional().meta({
      description:
        "Goals by faction id. A side with none has the share rule as its goal, and it ends the game. When the game ends, every side whose goal holds wins."
    })
  })
  .meta({ description: "How the game is won and when it ends." });

export const scenarioSchema = z
  .strictObject({
    $schema: z.string().optional(),
    specVersion: z.literal(2),
    id: slugSchema,
    name: textSchema,
    snapshotLabel: textSchema.meta({ description: "Starting date or moment, shown on setup and turn 1." }),
    listed: z.boolean().optional().meta({
      description: "Shown in the game setup and online pickers, and served online. A tutorial package is false."
    }),
    map: textSchema.meta({ description: "Path to the map package, relative to this file." }),
    victory: victorySchema,
    combat: combatSchema,
    ai: aiSchema,
    sources: z.array(sourceSchema).default([]),
    ruleset: z.literal("rule-modules").meta({ description: "Rules chosen per area by the rules object." }),
    rules: rulesSchema,
    units: z.array(
      unitSchema.extend({
        generalId: slugSchema.optional().meta({
          description: "U5: the roster general this unit is. Required exactly on units of a general type (L21)."
        })
      })
    ),
    unitTypes: z.array(modularUnitTypeSchema).min(1),
    factions: z
      .array(
        z.strictObject({
          ...factionShape,
          startingStock: resourcesSchema
            .optional()
            .meta({ description: "$7: treasury on turn 1. Required with an economy module (L15)." }),
          seatTerritoryId: slugSchema
            .optional()
            .meta({ description: "D7: where replacement generals appear. Required with generals (L21)." }),
          ...basisShape
        })
      )
      .min(2),
    territories: z
      .array(
        z.strictObject({
          ...territoryShape,
          capitalSubTerritoryId: slugSchema
            .optional()
            .meta({ description: "W3: the capital sub-territory. Required with sub-territories (L16)." }),
          weatherZone: slugSchema
            .optional()
            .meta({ description: "T2: climate zone. Required with a weather module (L20)." })
        })
      )
      .min(2),
    connections: z.array(
      connectionSchema({
        entry: z.tuple([slugSchema, slugSchema]).optional().meta({
          description: "P8: sub-territory entered on each side, in between order. Required with sub-territories (L19)."
        })
      })
    ),
    cities: z.array(
      z.strictObject({
        ...cityShape,
        subTerritoryId: slugSchema
          .optional()
          .meta({ description: "The sub-territory the city stands in. Required with sub-territories (L16)." })
      })
    ),
    subTerritories: z.array(subTerritorySchema).default([]),
    subTerritoryBorders: subTerritoryBordersSchema.default([]),
    links: z.array(linkSchema).default([]),
    linkModifiers: z.array(linkModifierRuleSchema).default([]),
    linkProjects: linkProjectsSchema.optional(),
    resources: z
      .array(
        z.strictObject({
          id: slugSchema,
          name: textSchema,
          display: z
            .strictObject({
              unit: positiveWholeSchema.meta({
                description: "How many of the real thing one point stands for (one Manpower is about 1,000 men)."
              }),
              suffix: textSchema.meta({ description: 'Written after the points: "k" makes 18 points read "18k".' })
            })
            .optional()
            .meta({ description: "EB-12: how amounts read. Absent means plain numbers." })
        })
      )
      .default([]),
    development: z.array(developmentSchema).default([]),
    buildings: z.array(buildingSchema).default([]),
    improvements: improvementsSchema.optional(),
    recruitment: recruitmentSchema.optional(),
    upkeep: upkeepSchema
      .optional()
      .meta({ description: "D1: what happens when upkeep cannot be paid. Required when a unit type has upkeep." }),
    movement: movementSchema.optional(),
    d20: d20Schema,
    weather: weatherSchema.optional(),
    calendar: calendarSchema.optional(),
    air: airSchema.optional(),
    diplomacy: diplomacySchema.optional(),
    generals: generalsSchema.optional(),
    voices: voicesSchema.optional(),
    manifest: manifestSchema.optional().meta({
      description: "Manifesting: branches and items. Absent: the scenario has no Manifest tree and plays as before."
    }),
    theme: themeSchema.optional()
  })
  .meta({ title: "Spanish Diplomacy scenario package", description: "Rules data interpreted by the game engine." });

export type ScenarioDocument = z.infer<typeof scenarioSchema>;
