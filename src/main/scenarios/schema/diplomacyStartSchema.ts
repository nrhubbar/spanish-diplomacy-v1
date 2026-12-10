import { z } from "zod";
import { basisShape, positiveWholeSchema, slugSchema, typedEntry } from "./coreSchema.ts";

/**
 * The diplomacy a scenario starts with, as data. Wars and
 * treaties in force on turn 1, in the same shape as treaties signed in play: who, which clauses,
 * and the last turn in force. A starting treaty counts as signed before turn 1, so it is in force
 * from the first turn. Only the clauses that stand for a treaty's turns may start in force; the
 * ones that act once at signing (a payment, ground, an item) or name a turn or a pact of play
 * cannot.
 */

const secret = z.literal(true).optional().meta({
  description:
    "Refused by the loader: starting treaties are public, because the scenario file every player has holds them. Kept in the shape so the refusal can say why."
});
const side = slugSchema.meta({ description: "A faction id." });

export const startClauseSchema = z
  .discriminatedUnion("@type", [
    typedEntry("non-aggression", {
      members: z.array(side).min(2).meta({ description: "The pact's members. Each is a party." }),
      pact: z.enum(["coalition", "defensive"]).optional().meta({
        description:
          "A coalition (no attacks on each other, shared sight) or a defensive pact (answer an attack on a member). Absent: plain non-aggression."
      }),
      secret
    }),
    typedEntry("subsidy", {
      amount: positiveWholeSchema.meta({ description: "Paid at each income step while the treaty is in force." }),
      from: side,
      resourceId: slugSchema,
      to: side,
      secret
    }),
    typedEntry("passage", {
      from: side.meta({ description: "The grantor, whose ground it is." }),
      to: side.meta({ description: "The grantee." }),
      territoryIds: z
        .array(slugSchema)
        .min(1)
        .meta({ description: "Territories the grantor holds whole at the start." }),
      secret
    }),
    typedEntry("trade-agreement", { a: side, b: side, secret }),
    typedEntry("open-books", { shown: side, viewer: side, secret })
  ])
  .meta({ description: "A clause in force from the start." });

export const diplomacyStartSchema = z
  .strictObject({
    wars: z
      .array(
        z.strictObject({
          between: z.tuple([side, side]).meta({ description: "The two sides at war, in any order." }),
          ...basisShape
        })
      )
      .default([])
      .meta({ description: "Pairs of sides formally at war on turn 1." }),
    treaties: z
      .array(
        z.strictObject({
          id: slugSchema.meta({ description: "Unique among the starting treaties." }),
          parties: z
            .array(side)
            .min(2)
            .meta({ description: "The sides bound by it. None may be at war with another." }),
          clauses: z.array(startClauseSchema).min(1),
          endTurn: positiveWholeSchema.meta({
            description: "The last turn it is in force. At most the diplomacy block's maxLifetime."
          }),
          ...basisShape
        })
      )
      .default([])
      .meta({
        description:
          "Treaties in force on turn 1, judged by the same clause rules and limits as a treaty signed in play."
      })
  })
  .meta({
    description:
      "The wars and treaties the scenario starts with. Absent: every side starts at peace and bound by nothing."
  });
