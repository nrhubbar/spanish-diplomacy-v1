import { z } from "zod";
import { basisShape, positiveWholeSchema, shareSchema, slugSchema, wholeSchema } from "./coreSchema.ts";

/**
 * Talk: the `voices` block. Who speaks with which voice, the stock lines of each
 * voice, and the limits of chat. Absent: the scenario has no chat. The intent and claim names of
 * `lines` are checked against the engine's lists by the loader (`voicesChecks.ts`).
 */

/** The only slots a line may hold: a side (`Side` with a capital where a sentence must begin with it), a second side, a number, a territory and a turn. */
export const lineSlots = ["side", "Side", "other", "number", "place", "Place", "turn"] as const;

const slotPattern = /\{([^{}]*)\}/gu;

/** One stock line: plain English with only the slots above, short enough to read at a glance. */
const lineSchema = z
  .string()
  .min(1)
  .max(140)
  .refine(
    (text) =>
      [...text.matchAll(slotPattern)].every((match) => (lineSlots as readonly string[]).includes(match[1] ?? "")),
    "A line may hold only the slots side, other, number, place and turn."
  )
  .refine(
    (text) => !text.replaceAll(slotPattern, "").includes("{") && !text.replaceAll(slotPattern, "").includes("}"),
    "A line has no stray braces."
  );

/** Lines for a lead or a tail may be empty (a voice that adds nothing at that point). */
const fragmentSchema = z
  .string()
  .max(80)
  .refine(
    (text) =>
      [...text.matchAll(slotPattern)].every((match) => (lineSlots as readonly string[]).includes(match[1] ?? "")),
    "Slots only from the closed set."
  );

const linesSchema = z.record(z.string(), z.record(z.string(), z.array(lineSchema).min(1)));

const voiceSchema = z.strictObject({
  name: z.string().min(1).meta({ description: "What the voice is called, for writers." }),
  character: z
    .string()
    .min(1)
    .meta({ description: "How the voice sounds and what to avoid, for whoever writes more lines." }),
  leads: z
    .strictObject({
      hostile: z.array(fragmentSchema).min(1),
      neutral: z.array(fragmentSchema).min(1),
      warm: z.array(fragmentSchema).min(1),
      wary: z.array(fragmentSchema).min(1)
    })
    .meta({
      description: "What the voice says first, by how it stands toward the asker. Any of them may be empty text."
    }),
  tableLeads: z
    .strictObject({
      hostile: z.array(fragmentSchema).min(1).optional(),
      neutral: z.array(fragmentSchema).min(1).optional(),
      warm: z.array(fragmentSchema).min(1).optional(),
      wary: z.array(fragmentSchema).min(1).optional()
    })
    .optional()
    .meta({
      description:
        'The leads used instead at the table, where everyone listens: no "in confidence" before a whole table. A band left out uses its `leads`.'
    }),
  tails: z
    .array(fragmentSchema)
    .default([])
    .meta({ description: "What the voice may add last. A line may have none." }),
  lines: linesSchema
    .optional()
    .meta({ description: "Lines this voice words differently from the common ones, by intent and claim." })
});

export const voicesSchema = z
  .strictObject({
    assign: z
      .record(slugSchema, slugSchema)
      .meta({ description: "The voice each faction speaks with, by faction id. Every faction has one." }),
    bands: z
      .strictObject({
        hostile: wholeSchema.max(100).meta({ description: "Trust below this is hostile." }),
        wary: wholeSchema.max(100).meta({ description: "Trust below this (and not hostile) is wary." }),
        neutral: wholeSchema
          .max(100)
          .meta({ description: "Trust below this (and not wary) is neutral; at or above it, warm." })
      })
      .meta({ description: "How a computer player stands toward the person asking, from its trust in them." }),
    choice: z.strictObject({
      lieFrom: shareSchema.meta({
        description: "A persona whose deception is below this never states a falsehood about its intention."
      }),
      lies: z.boolean().meta({
        description:
          "Whether a computer may state a falsehood at all. True in the shipped scenarios: a firm answer may be false, within lieFrom and the shares of the choice."
      }),
      bluffShare: shareSchema.meta({
        description: "How often, against a hiding lie, a persona states a falsehood where it has nothing to hide."
      }),
      refuseShare: shareSchema.meta({
        description: "Of the answers a hostile asker is not given, the share that are a plain refusal."
      })
    }),
    keywordConfidence: shareSchema.meta({
      description: "How sure a free text message must be a known question before it is answered as one."
    }),
    limits: z.strictObject({
      channelPerSeat: positiveWholeSchema.max(100).meta({
        description:
          "Messages one seat may send to one channel in a turn. The cap is the seat's own, so fewer than all the seats cannot use up a channel."
      }),
      groupMax: positiveWholeSchema.min(3).max(22).meta({ description: "Sides in one group channel." }),
      groupMin: positiveWholeSchema
        .min(3)
        .max(22)
        .meta({ description: "Sides it takes to make a group channel (two is a pair)." }),
      groupsPerWindow: positiveWholeSchema
        .max(10)
        .meta({ description: "New group channels one seat may open in `windowTurns` turns." }),
      groupsPerTurn: positiveWholeSchema.max(10).meta({ description: "Group channels a seat may open in a turn." }),
      keepTurns: positiveWholeSchema.max(99).meta({
        description:
          "Turns a message is kept. Older messages go, in every channel alike; a reported one stays until the host clears the report."
      }),
      logPerSeat: positiveWholeSchema.max(20).meta({
        description:
          "Statements of intention a computer may log for one asker in a turn; the log holds this many for every side in the game, so no coalition short of all the seats can fill it. When it is full a computer hedges."
      }),
      maxMutes: positiveWholeSchema.max(50).meta({ description: "People one seat may mute." }),
      openPerWindow: positiveWholeSchema.max(30).meta({
        description:
          "New pair and group channels one seat may open in `windowTurns` turns. Only its own openings count: nothing another seat does lowers it."
      }),
      channelTurns: positiveWholeSchema
        .max(99)
        .meta({ description: "A pair or group is dropped this many turns after it was opened, whoever speaks in it." }),
      windowTurns: positiveWholeSchema.max(99).meta({ description: "The turns a seat's openings are counted over." }),
      reportsPerSeat: positiveWholeSchema
        .max(20)
        .meta({ description: "Reports one seat may have waiting for the host." }),
      reportsPerTurn: positiveWholeSchema.max(20).meta({ description: "Reports a seat may make in a turn." }),
      ringGroup: positiveWholeSchema.max(200).meta({
        description:
          "Messages each author keeps in a group channel (their last ones; nobody's words push another's off)."
      }),
      ringPair: positiveWholeSchema.max(200).meta({ description: "Messages each author keeps in a pair channel." }),
      ringTable: positiveWholeSchema.max(200).meta({ description: "Messages each author keeps at the table." }),
      saidPerTurn: positiveWholeSchema
        .max(100)
        .meta({ description: "Messages and questions a seat may send in a turn." }),
      tablePerTurn: positiveWholeSchema
        .max(50)
        .meta({ description: "Messages one seat may send to the table in a turn." }),
      textMax: positiveWholeSchema.max(1000).meta({ description: "Characters in a free text message." }),
      tonePerSeat: positiveWholeSchema.max(200).meta({
        description:
          "Tone records kept for one speaker; its oldest go first and nobody's tone evicts another speaker's."
      })
    }),
    names: z.record(slugSchema, z.string().min(1)).meta({
      description:
        'Each side\'s name as it reads inside a sentence ("the Papal States", "Russia"), by faction id. Every faction has one.'
    }),

    lines: linesSchema.meta({
      description:
        "The common stock lines, by intent and claim (`any` for the lines every intent falls back on), each with variants."
    }),
    understand: z
      .strictObject({
        friendly: z.array(z.string().min(1)).min(1).meta({ description: "Words of a kind tone." }),
        hostile: z.array(z.string().min(1)).min(1).meta({ description: "Words of a harsh tone." }),
        keywords: z
          .record(
            z.string(),
            z.strictObject({ strong: z.array(z.string().min(1)).min(1), weak: z.array(z.string().min(1)).min(1) })
          )
          .meta({
            description:
              "For each intent of the fixed list, the phrases that alone make a free text that question (strong) and the words that must add up to it (weak). All lower case."
          }),
        negations: z
          .array(z.string().min(1))
          .min(1)
          .meta({ description: "Words that turn a kind word just after them." }),
        self: z.array(z.string().min(1)).min(1).meta({
          description:
            "Words by which a speaker means themselves or their own side. A question about an attack needs one of them or a side it knows."
        })
      })
      .meta({
        description:
          "The small table a free text message is read against. A text that is not clearly one question is tone alone."
      }),
    tone: z.strictObject({
      fade: z
        .array(z.number().gte(0).lte(1))
        .min(1)
        .max(6)
        .meta({ description: "How much of a turn's tone still counts, by turns ago (index 0 is this turn)." }),
      perTurn: z
        .number()
        .positive()
        .max(2)
        .meta({ description: "Most points one speaker's tone toward one computer player may be worth in a turn." }),
      step: z.number().positive().max(2).meta({ description: "Points of one friendly or hostile message." })
    }),
    voices: z.record(slugSchema, voiceSchema).refine((voices) => Object.keys(voices).length > 0, "At least one voice."),
    ...basisShape
  })
  .meta({ description: "Milestone 5, Talk: voices, stock lines and chat limits. Absent: the scenario has no chat." });
