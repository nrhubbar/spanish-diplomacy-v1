import { z } from "zod";
import {
  basisShape,
  markerEntry,
  positiveWholeSchema,
  resourcesSchema,
  shareSchema,
  slugSchema,
  textSchema,
  typedEntry,
  wholeSchema
} from "./coreSchema.ts";
import { clauseTypeNames } from "./diplomacySchema.ts";

/**
 * Manifesting: the `manifest` block. Imports only zod (and sibling schema files), like the rest of
 * the scenario schema. The literal lists here must equal their copies in `engine/types/manifest.ts`
 * (a unit test checks).
 */

export const manifestKindNames = ["unique", "common", "contested", "repeatable"] as const;
export const manifestEffectNames = [
  "roll-modifier",
  "defence-roll",
  "command-bonus",
  "rally",
  "replenish-discount",
  "recruit-slots",
  "grant-units",
  "grant-stock",
  "grant-building",
  "unlocks-recruit",
  "cost-modifier",
  "battle-grade-modifier",
  "trust-change",
  "later-cost"
] as const;

const signedRoll = z
  .number()
  .int()
  .refine((value) => value !== 0, "A roll change of 0 does nothing.");
const itemRef = slugSchema.meta({ description: "An item id from this block." });
const places = z.array(slugSchema).min(1).meta({ description: "Territory ids, in the order they are tried." });

const leafOptions = [
  typedEntry("item-done", { itemId: itemRef }),
  typedEntry("item-excluded", { itemId: itemRef }),
  typedEntry("unlocked", {
    unitTypeId: slugSchema.meta({ description: "A unit type some item of the faction unlocked (`unlocks-recruit`)." })
  }),
  typedEntry("holds-territory", { territoryId: slugSchema }),
  typedEntry("holds-city", { cityId: slugSchema }),
  typedEntry("holds-airfield", {
    territoryId: slugSchema.optional().meta({ description: "Only in this territory. Absent: anywhere." })
  }),
  typedEntry("has-building", {
    buildingId: slugSchema,
    territoryId: slugSchema.optional().meta({ description: "Only in this territory. Absent: anywhere." })
  }),
  typedEntry("turn-at-least", { turn: positiveWholeSchema }),
  typedEntry("turn-at-most", { turn: positiveWholeSchema }),
  markerEntry("enemy-next-to-seat"),
  typedEntry("holds-count", {
    count: positiveWholeSchema,
    of: z
      .array(slugSchema)
      .min(1)
      .optional()
      .meta({ description: "Territory ids. Absent: every territory that counts for victory." })
  }).meta({ description: "The side holds at least `count` whole territories of `of` (every part of a divided one)." }),
  typedEntry("side-holds-at-most", {
    faction: slugSchema.meta({ description: "Another side." }),
    count: wholeSchema,
    of: z
      .array(slugSchema)
      .min(1)
      .optional()
      .meta({ description: "Territory ids. Absent: every territory that counts for victory." })
  }).meta({ description: "The named side holds at most `count` whole territories of `of`: its borders shrunk." }),
  typedEntry("side-alive", {
    faction: slugSchema.optional().meta({ description: "Another side. Absent: the side itself." })
  }).meta({ description: "The side holds any ground: a territory, or a part of one." }),
  typedEntry("side-gone", { faction: slugSchema.meta({ description: "Another side." }) }).meta({
    description: "The named side holds no ground at all."
  }),
  typedEntry("treaty-in-force", {
    with: slugSchema.meta({ description: "Another side." }),
    clause: z.enum(clauseTypeNames).meta({ description: "A clause type the scenario's diplomacy allows." })
  }).meta({
    description:
      "A treaty in force between the side and `with` has a clause of this type naming both of them. Needs a diplomacy block."
  }),
  typedEntry("trust-at-least", {
    with: slugSchema.meta({ description: "Another side." }),
    value: wholeSchema.max(100)
  }).meta({
    description:
      "The trust `with` has in the side, on the public ledger, is at least `value` (0 to 100). Needs a diplomacy block."
  })
] as const;

const leafConditionSchema = z.discriminatedUnion("@type", leafOptions);

/** A condition: one of the leaves, or `any-of` a list of them. Manifest requirements and goals share them. */
export const manifestConditionSchema = z.discriminatedUnion("@type", [
  ...leafOptions,
  typedEntry("any-of", {
    of: z
      .array(leafConditionSchema)
      .min(2)
      .meta({ description: "True when at least one holds. Leaves only; they do not nest." })
  })
]);

export const manifestEffectSchema = z.discriminatedUnion("@type", [
  typedEntry("roll-modifier", {
    role: z.enum(["attack", "defence", "air"]),
    roll: signedRoll.meta({
      description:
        "Added to the d20 for this faction's side when it takes the role. Negative favours the other side. `air`: added to the air battle roll of each of the faction's fighters (aircraft that fly Patrol)."
    })
  }),
  typedEntry("defence-roll", {
    roll: positiveWholeSchema,
    territoryIds: places.meta({ description: "Territories where the faction defends at +roll." })
  }),
  typedEntry("command-bonus", {
    roll: positiveWholeSchema.meta({
      description: "Added to the d20 for the faction's side in a battle where it has a general."
    })
  }),
  markerEntry("rally").meta({
    description:
      "Units of the faction that were beaten and demoralized at the start of the turn recover their morale (as if a general rallied them). It has nothing to do with Manpower."
  }),
  typedEntry("replenish-discount", {
    resource: slugSchema,
    share: shareSchema.refine((value) => value > 0, "A discount of 0 does nothing.")
  }),
  typedEntry("recruit-slots", {
    extra: positiveWholeSchema,
    territoryIds: z
      .array(slugSchema)
      .default([])
      .meta({ description: "Territories that gain the slots. Empty: every territory the faction holds." })
  }),
  typedEntry("grant-units", {
    unitTypeId: slugSchema,
    count: positiveWholeSchema,
    at: places.meta({
      description:
        "Where they arrive: the first territory in this list the faction controls (with the building the type moves to, if it has `moveRequires`). If it holds none, the item stays locked and says so."
    })
  }),
  typedEntry("grant-stock", { amount: resourcesSchema }),
  typedEntry("grant-building", {
    buildingId: slugSchema,
    at: places.meta({
      description:
        "ONE building is built, at the first of these places the faction holds. A place is a territory (held when the faction holds its capital part, or controls it where it has no parts), a sub-territory or a city: the last two name exactly that district. In a territory, in its capital part if it has one, else in the first part that lacks the building and where it may stand (its buildable list, capital and city rules). The territories need sub-territories. If there is no such place, the item stays locked and says so."
    }),
    each: z.boolean().default(false).meta({
      description: "true: one in every such part of every listed territory the faction holds, instead of one building."
    })
  }),
  typedEntry("unlocks-recruit", {
    unitTypeId: slugSchema.meta({
      description:
        "A unit type that an item of a faction unlocks is locked to that faction until it finishes one (a bypassed one counts); other factions recruit it as before. Its own recruit rules still apply."
    })
  }),
  typedEntry("cost-modifier", {
    target: z.enum(["unit", "building"]),
    id: slugSchema.meta({ description: "A unit type id (its Recruit price) or building id (its Build price)." }),
    resource: slugSchema,
    amount: positiveWholeSchema.optional().meta({ description: "Points taken off. Give amount or share, not both." }),
    share: shareSchema
      .refine((value) => value > 0, "A discount of 0 does nothing.")
      .optional()
      .meta({ description: "Share taken off, rounded to a whole point at least 0. Give amount or share, not both." })
  }),
  typedEntry("battle-grade-modifier", {
    side: z.enum(["attacker", "defender"]).meta({ description: "The side the faction takes in the battle." }),
    gradeId: slugSchema.meta({ description: "The result whose row changes." }),
    lossPercent: wholeSchema
      .max(100)
      .optional()
      .meta({ description: "The faction's side loses this share of its men in that result instead." }),
    demoralized: z
      .enum(["none", "half", "all"])
      .optional()
      .meta({ description: "Whether its units are demoralized in that result instead." })
  }),
  typedEntry("trust-change", {
    factionId: slugSchema.meta({ description: "The side whose trust in the item's faction moves." }),
    amount: z
      .number()
      .int()
      .refine((value) => value !== 0, "A trust change of 0 does nothing.")
      .meta({
        description:
          "Points of trust (the ledger runs 0 to 100), positive or negative, applied once when the item lands. Needs a diplomacy block."
      })
  }).meta({
    description:
      "When the item lands, `factionId`'s trust in the item's faction moves by `amount`, through the same ledger and limits as every other change. The scenario's drift pulls it back over the turns that follow."
  }),
  typedEntry("later-cost", {
    resources: resourcesSchema.meta({ description: "Paid at the start of each of the next `turns` turns." }),
    turns: positiveWholeSchema.max(20)
  }).meta({
    description:
      "A price that follows the item: `resources` leave the faction's stock at the start of each of the `turns` turns after it lands. What the stock cannot cover becomes a debt that the next income pays first."
  })
]);

/** Which loader checks a scenario's manifest keeps. Lives at the scenario's top level, outside the generated manifest block. */
export const manifestRulesSchema = z
  .strictObject({
    breakEvenCheck: z.boolean().default(true).meta({
      description:
        "true (default): an item that grants units must cost less than those units' recruit price, or carry a bonus effect besides the units, or a trade-off (trust-change below 0, later-cost, or excludedBy). The loader fails without it. Set false only while a scenario's cards are being reworked."
    })
  })
  .meta({ description: "Which loader checks the scenario's manifest keeps." });

const aidSchema = z
  .strictObject({
    table: z
      .array(
        z.strictObject({
          upTo: positiveWholeSchema.max(20),
          change: z.union([z.literal(-1), z.literal(0), z.literal(1)])
        })
      )
      .min(1)
      .meta({
        description:
          "Bands that rise and end at 20: a d20 up to `upTo` changes the units sent by `change`. Printed on the item before it starts."
      })
  })
  .meta({
    description: "A foreign-aid roll: one unit short, as stated, or one unit over. Applies to the item's grant-units."
  });

export const manifestItemSchema = z
  .strictObject({
    id: slugSchema,
    branch: slugSchema,
    name: textSchema,
    description: textSchema.meta({ description: "One plain sentence for the detail panel: what it does." }),
    kind: z.enum(manifestKindNames).meta({
      description:
        "unique: one faction (`factions` has one). common: every faction separately (`factions` absent or listing several). contested: several factions, the first to finish holds it (two or more in `factions`). repeatable: again and again by the listed factions."
    }),
    factions: z.array(slugSchema).min(1).optional().meta({
      description:
        "Who may manifest it. Required for unique, contested and repeatable items; absent on a common item means every faction."
    }),
    tradeable: z
      .boolean()
      .default(false)
      .meta({ description: "A common item that a treaty may give to another faction." }),
    setback: z
      .boolean()
      .default(false)
      .meta({ description: "Opens only while an enemy stands next to the faction's seat; takes 1 turn." }),
    cost: resourcesSchema.meta({
      description: "Paid when the item starts. Prices follow the payback rule: 4 to 5 turns of what it returns."
    }),
    turns: z
      .number()
      .int()
      .min(1)
      .max(3)
      .meta({ description: "Turns of progress from the order. It lands the turn after the last." }),
    requires: z
      .array(manifestConditionSchema)
      .default([])
      .meta({ description: "Every condition must hold to start the item." }),
    excludedBy: z
      .array(itemRef)
      .default([])
      .meta({ description: "Finishing any of these closes this item for the faction." }),
    bypass: z.array(manifestConditionSchema).default([]).meta({
      description: "When all hold, the item counts as done with nothing given, and its children open. Empty: never."
    }),
    effects: z.array(manifestEffectSchema).min(1),
    aid: aidSchema.optional(),
    ...basisShape
  })
  .meta({ description: "One manifest item. Needs sources or a note for its numbers." });

export const manifestPlanSchema = z
  .strictObject({
    id: slugSchema,
    factionId: slugSchema,
    items: z.array(itemRef).min(1).meta({
      description: "In the order a computer player wants them. It skips what it cannot start yet and comes back to it."
    })
  })
  .meta({
    description:
      "A computer player's plan. A faction may have several; its seeded choice picks one that agrees with what it has done."
  });

export const manifestSchema = z
  .strictObject({
    branches: z.array(z.strictObject({ id: slugSchema, name: textSchema })).min(1),
    items: z.array(manifestItemSchema).min(1),
    plans: z
      .array(manifestPlanSchema)
      .default([])
      .meta({ description: "Plans for the computer players. A faction with none follows its cheapest open items." }),
    slots: z
      .strictObject({
        base: positiveWholeSchema.max(2).default(1).meta({ description: "Slots every faction has." }),
        max: positiveWholeSchema
          .max(2)
          .default(2)
          .meta({ description: "The most slots a faction may have, with slot buildings." })
      })
      .default({ base: 1, max: 2 }),
    ...basisShape
  })
  .meta({
    title: "Manifesting",
    description:
      "Branches and items of the Manifest tree. Requirement chains are at most 5 items deep, every item is reachable, and there are no cycles (loader checks)."
  });
