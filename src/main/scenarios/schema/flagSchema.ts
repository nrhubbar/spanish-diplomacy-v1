import { z } from "zod";

/**
 * A side's flag, drawn as a few simple layers, bottom first. Positions and sizes are
 * shares of the flag: x and w of its width, y, h and r of its height. Imports only zod, so
 * `npm run spec:build` can run it under Node.
 */

/** A flag colour: `hsla(h, s%, l%, a)`, or `#rrggbb`. */
export const flagColourSchema = z
  .string()
  .regex(
    /^(?:#[0-9a-fA-F]{6}|hsla\(\s*\d{1,3}(?:\.\d+)?\s*,\s*\d{1,3}(?:\.\d+)?%\s*,\s*\d{1,3}(?:\.\d+)?%\s*,\s*(?:0|1|0?\.\d+|1\.0+)\s*\))$/,
    "Flag colours are hsla(h, s%, l%, a) or #rrggbb."
  );

const share = z.number().gte(0).lte(1);
const stripesShape = {
  colours: z
    .array(flagColourSchema)
    .min(2)
    .meta({ description: "The stripes' colours, top to bottom or hoist to fly." }),
  weights: z
    .array(z.number().positive())
    .optional()
    .meta({ description: "Each stripe's relative size, one per colour. Absent: equal stripes." })
};

/** Stripes with weights give one weight per colour. */
const stripesSchema = <const Kind extends "hstripes" | "vstripes">(kind: Kind, description: string) =>
  z
    .strictObject({
      "@type": z.literal(kind),
      "@data": z
        .strictObject(stripesShape)
        .refine((data) => data.weights === undefined || data.weights.length === data.colours.length, {
          message: "Give one weight per stripe colour.",
          path: ["weights"]
        })
    })
    .transform(({ "@data": data }) => ({ kind, ...data }))
    .meta({ description });

const typed = <const Kind extends string, Shape extends z.ZodRawShape>(kind: Kind, shape: Shape, description: string) =>
  z
    .strictObject({ "@type": z.literal(kind), "@data": z.strictObject(shape) })
    .transform(({ "@data": data }) => ({ kind, ...data }))
    .meta({ description });

export const flagLayerSchema = z.discriminatedUnion("@type", [
  typed("field", { colour: flagColourSchema }, "The whole flag in one colour."),
  stripesSchema("hstripes", "Horizontal stripes, top to bottom."),
  stripesSchema("vstripes", "Vertical stripes, hoist to fly."),
  typed(
    "cross",
    {
      colour: flagColourSchema,
      width: share.meta({ description: "The arms' thickness, a share of the height." }),
      x: share.optional().meta({
        description:
          "Where the upright stands, a share of the width. Absent: the middle; a Nordic cross sits toward the hoist."
      }),
      length: share.optional().meta({
        description: "A couped cross: each arm's full length, a share of the height. Absent: the arms reach the edges."
      })
    },
    "An upright cross."
  ),
  typed(
    "saltire",
    { colour: flagColourSchema, width: share.meta({ description: "The bars' thickness, a share of the height." }) },
    "A diagonal cross from corner to corner."
  ),
  typed(
    "burgundy-cross",
    {
      colour: flagColourSchema,
      width: share.meta({ description: "The staves' thickness, a share of the height." }),
      x: share,
      y: share,
      w: share,
      h: share
    },
    "The Cross of Burgundy: a saltire of two knotted staves, in the box x, y, w, h."
  ),
  typed(
    "canton",
    { colour: flagColourSchema, x: share.optional(), y: share.optional(), w: share, h: share },
    "A rectangle, by default in the upper hoist corner."
  ),
  typed("disc", { colour: flagColourSchema, cx: share, cy: share, r: share }, "A disc."),
  typed(
    "crescent",
    {
      colour: flagColourSchema,
      cx: share,
      cy: share,
      r: share,
      star: z.boolean().optional().meta({ description: "A five-pointed star in the crescent's opening." })
    },
    "A crescent opening toward the fly."
  ),
  typed(
    "lozenges",
    {
      colours: z.tuple([flagColourSchema, flagColourSchema]),
      columns: z.number().int().positive(),
      rows: z.number().int().positive()
    },
    "A field of diamonds in two alternating colours."
  )
]);

export const flagSchema = z
  .strictObject({
    ratio: z
      .tuple([z.number().positive(), z.number().positive()])
      .optional()
      .meta({ description: "Width to height. Absent: 3:2." }),
    layers: z.array(flagLayerSchema).min(1),
    note: z.string().min(1).optional().meta({ description: "Design note: which flag this is and what was simplified." })
  })
  .meta({
    description:
      "Item 4: the side's period flag, simplified, shown beside its name. Absent: a plain field in the side's colour."
  });
