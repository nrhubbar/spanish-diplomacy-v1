import { z } from "zod";
import { basisShape, positiveWholeSchema, resourcesSchema, slugSchema, wholeSchema } from "./coreSchema.ts";
import { diplomacyStartSchema } from "./diplomacyStartSchema.ts";

/**
 * The `diplomacy` block. What treaties may hold and how big they may be. Absent: the
 * scenario has no diplomacy. The clause list must equal `clauseTypes` in `engine/types/diplomacy.ts`
 * (a unit test checks).
 */

export const clauseTypeNames = [
  "transfer",
  "hand-ground",
  "give-item",
  "passage",
  "trade-agreement",
  "subsidy",
  "non-aggression",
  "joint-attack",
  "act-for-me",
  "leave-pact",
  "open-books"
] as const;

export const diplomacySchema = z
  .strictObject({
    clauses: z.array(z.enum(clauseTypeNames)).min(1).meta({ description: "The clause types a draft may use." }),
    crisisTurns: positiveWholeSchema.max(9).default(1).meta({
      description:
        "Turns two sides have to settle a crisis (the holder grants Military Access, or one side moves all its armies out) before they are at war in the place: 1 means by the end of the next turn."
    }),
    giftCap: z.strictObject({
      turnsOfIncome: positiveWholeSchema.meta({
        description: "A one-sided transfer may not exceed this many turns of the giver's income."
      })
    }),
    limits: z.strictObject({
      maxAmount: positiveWholeSchema.meta({ description: "The most one clause moves, in points." }),
      maxAttachedOrders: positiveWholeSchema.max(16).meta({ description: "Orders an ultimatum may carry." }),
      maxClauses: positiveWholeSchema.max(8).meta({ description: "Clauses in one draft." }),
      maxLifetime: positiveWholeSchema.max(99).meta({ description: "Turns a treaty may stay in force." }),
      maxDraftBytes: positiveWholeSchema
        .max(2000)
        .meta({ description: "Bytes, as JSON, all of one author's open drafts may take together." }),
      maxDraftsNamingSide: positiveWholeSchema
        .max(6)
        .meta({ description: "Open drafts that may name one side as a party, from all authors." }),
      maxOpenDrafts: positiveWholeSchema
        .max(3)
        .meta({ description: "Drafts one faction may have open at once, as author." }),
      maxPacts: positiveWholeSchema.max(4).meta({ description: "Pacts one faction may be a member of at once." }),
      maxUltimatums: positiveWholeSchema
        .max(4)
        .default(2)
        .meta({ description: "Ultimatums one faction may have open at once, one to each target." }),
      maxParties: positiveWholeSchema.min(2).max(8).meta({ description: "Parties to one draft." }),
      maxTreatiesPerSide: positiveWholeSchema
        .max(6)
        .meta({ description: "Treaties in force a side may be party to at once." }),
      maxTreatyBytes: positiveWholeSchema
        .max(6000)
        .meta({ description: "Bytes, as JSON, all the treaties in force a side is party to may take together." })
    }),
    trust: z.strictObject({
      base: wholeSchema.max(100).meta({
        description:
          "What a pair trusts each other when nothing says otherwise, and what each turn's drift moves toward."
      }),
      broke: z.strictObject({
        others: wholeSchema.max(100).meta({
          description:
            "Points every other side's trust in the breaker falls by, times its stance toward the victim (a friend loses them, a rival gains them)."
        }),
        victim: wholeSchema
          .max(100)
          .meta({ description: "Points the victim's trust in a side that broke a promise to it falls by." })
      }),
      carriedOut: wholeSchema.max(100).meta({
        description: "Points of trust for a joint attack, a paid action or a promised departure carried out."
      }),
      defenceTurns: positiveWholeSchema
        .max(9)
        .meta({ description: "Turns a defensive pact's members have to answer an attack on a member." }),
      drift: wholeSchema.max(10).meta({ description: "Points each turn moves a pair's trust toward the base." }),
      keepEntries: positiveWholeSchema
        .max(100)
        .meta({ description: "Named ledger entries kept; older ones are dropped and the numbers stay." }),
      kept: z.strictObject({
        amount: wholeSchema.max(100).meta({ description: "Points of trust for each turn a promise is kept." }),
        cap: wholeSchema.max(100).meta({ description: "Trust this reward never raises a pair above." })
      }),
      notice: wholeSchema.max(100).meta({
        description: "Points of trust the other parties lose in a side that ends a pact or treaty with notice."
      }),
      noticeTurns: positiveWholeSchema.max(9).meta({ description: "Turns of notice an ending needs." }),
      rivals: z
        .array(z.tuple([slugSchema, slugSchema]))
        .default([])
        .meta({ description: "Pairs of sides that are rivals: each counts as hostile to the other's friends." }),
      start: z
        .array(z.strictObject({ from: slugSchema, to: slugSchema, value: wholeSchema.max(100) }))
        .default([])
        .meta({ description: "Starting trust where it is not the base: the first side's trust in the second." }),
      ultimatum: wholeSchema
        .max(100)
        .meta({ description: "Points of trust the target of an ultimatum loses in its sender." }),
      wary: wholeSchema.max(100).meta({ description: "At or below this trust a computer player refuses promises." })
    }),
    trade: z.strictObject({
      link: z
        .enum(["any", "border-or-port"])
        .meta({ description: "How two sides must be linked for a trade agreement to pay." }),
      maxPerFaction: positiveWholeSchema,
      percent: positiveWholeSchema.max(100).meta({
        description:
          "Whole percent of the partner's income each side gains a turn: each side earns on the other's income, so the poorer side gains more."
      }),
      commercial: z
        .strictObject({
          buildingId: slugSchema.meta({
            description: "The building that makes a port a commercial port (in a sub-territory with a port)."
          }),
          percent: positiveWholeSchema.max(100).meta({
            description:
              "Whole percent of the partner's income a side earns instead of percent, when it holds a commercial port and the partner holds any port."
          })
        })
        .optional()
        .meta({ description: "Sea trade through a commercial port. Absent: every trade pays percent." }),
      resourceId: slugSchema
    }),
    consent: z
      .strictObject({
        turns: positiveWholeSchema.max(12).meta({
          description: "Seasons, months or half-months of paid work before a case for war against one side is made."
        }),
        cost: resourcesSchema.meta({ description: "Paid at each income step while a case is being made." }),
        turnsByFaction: z
          .record(slugSchema, positiveWholeSchema.max(12))
          .optional()
          .meta({ description: "A side's own number of turns, where it is not `turns`." })
      })
      .optional()
      .meta({
        description:
          "Manufacturing consent: a side may move armies into, raid or support battles in ground held by a side it is not at war with only once it has made a case for war against that side. Fighting, or an attack on a fellow pact member, makes the case at once. Absent: no case is needed."
      }),
    start: diplomacyStartSchema.optional(),
    ...basisShape
  })
  .meta({ description: "Phase B1: treaty drafts, marks and clauses." });
