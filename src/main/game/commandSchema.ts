import { z } from "zod";
import { linkWorks, type BuildProject } from "../engine/types/state";
import { chatIntents, reportReasons } from "../engine/types/chat";
import { clauseTypes, marks, requestedActions } from "../engine/types/diplomacy";
import type { AirMission, Clause, MoveLeg, Order } from "../engine/types";
import type { GameRefusal, PlayerCommand } from "./types";

/**
 * What a player sends, parsed once where it arrives, as scenario packages are (the loader's
 * rule): past here the service trusts its shape, and the engine judges its sense. Unknown keys
 * are dropped and sizes are capped. Loads Zod, so only hosts import it.
 */

/** Far above anything a real turn holds. */
export const submissionLimits = {
  attached: 16,
  clauses: 8,
  id: 120,
  legs: 8,
  members: 24,
  orders: 600,
  parties: 8,
  territories: 6,
  text: 1000
} as const;

/** No id names something every object has, whatever it is later looked up in. */
const id = z
  .string()
  .min(1)
  .max(submissionLimits.id)
  .refine((value) => !(value in Object.prototype));
const whole = z.number().int().min(0).max(1_000_000);

const leg = z.object({ kind: z.enum(["land", "rail", "sea"]), to: id });
const project = z.discriminatedUnion("kind", [
  z.object({ buildingId: id, kind: z.literal("building") }),
  z.object({ developmentId: id, kind: z.literal("development") }),
  z.object({ improvement: z.enum(["port", "rail"]), kind: z.literal("improvement") }),
  z.object({ a: id, b: id, kind: z.literal("link"), work: z.enum(linkWorks) })
]);
const mission = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("raid"), subTerritoryId: id }),
  z.object({ kind: z.literal("patrol"), territoryId: id }),
  z.object({ kind: z.literal("support"), territoryId: id }),
  z.object({ kind: z.literal("recon"), territoryId: id })
]);
const faction = { factionId: id };
const unit = { ...faction, unitId: id };
const order = z.discriminatedUnion("kind", [
  z.object({
    ...unit,
    from: id,
    kind: z.literal("move"),
    legs: z.array(leg).min(1).max(submissionLimits.legs).exactOptional(),
    to: id
  }),
  z.object({ ...unit, from: id, kind: z.literal("withdraw"), to: id }),
  z.object({ ...unit, kind: z.literal("replenish") }),
  z.object({ ...unit, kind: z.literal("disband") }),
  z.object({ ...unit, kind: z.literal("air-mission"), mission }),
  z.object({ ...unit, kind: z.literal("sack") }),
  z.object({ ...faction, kind: z.literal("recruit"), territoryId: id, unitTypeId: id }),
  z.object({ ...faction, kind: z.literal("build"), project, subTerritoryId: id }),
  z.object({ ...faction, itemId: id, kind: z.literal("manifest"), slot: whole })
]);

const secret = z.literal(true).exactOptional();
const sides = z.array(id).min(2).max(submissionLimits.parties);
/** Every clause type, each with only its own fields; limits beyond these are the scenario's. */
const clause = z.discriminatedUnion("type", [
  z.object({ amount: whole, from: id, resourceId: id, secret, to: id, type: z.literal("transfer") }),
  z.object({
    from: id,
    secret,
    territoryId: id,
    to: id,
    type: z.literal("hand-ground")
  }),
  z.object({ from: id, itemId: id, secret, to: id, type: z.literal("give-item") }),
  z.object({
    from: id,
    secret,
    to: id,
    type: z.literal("passage")
  }),
  z.object({ a: id, b: id, secret, type: z.literal("trade-agreement") }),
  z.object({ amount: whole, from: id, resourceId: id, secret, to: id, type: z.literal("subsidy") }),
  z.object({
    members: sides,
    pact: z.enum(["coalition", "defensive"]).exactOptional(),
    pactId: id.exactOptional(),
    secret,
    type: z.literal("non-aggression")
  }),
  z.object({ attackers: sides, secret, territoryId: id, turn: whole, type: z.literal("joint-attack") }),
  z.object({
    action: z.object({ kind: z.enum(requestedActions), territoryId: id }),
    actor: id,
    amount: whole,
    payer: id,
    resourceId: id,
    secret,
    turn: whole,
    type: z.literal("act-for-me")
  }),
  z.object({ pactId: id, party: id, secret, type: z.literal("leave-pact") }),
  z.object({ secret, shown: id, type: z.literal("open-books"), viewer: id })
]);
const ultimatum = z.object({ orders: z.array(order).max(submissionLimits.attached), threat: id.exactOptional() });
const draftBody = z.object({
  clauses: z.array(clause).min(1).max(submissionLimits.clauses),
  lifetime: whole,
  parties: sides,
  public: z.literal(true).exactOptional(),
  ultimatum: ultimatum.exactOptional()
});

/** Free text: letters, digits, punctuation and spaces, with a new line and a tab; no control, invisible or direction-changing character (zero-width, right-to-left override, soft hyphen). The scenario's own, smaller cap is judged by the service. */
const text = z
  .string()
  .max(submissionLimits.text)
  .refine((value) => !/[^\P{C}\n\t]/u.test(value));

const turn = { turnNumber: whole };
const saved = { ...faction, ...turn, orders: z.array(order).max(submissionLimits.orders), revision: whole };

/** Only what a player may send: no `advance` or `expire`, and no player or game, which the host knows. */
export const commandSchema = z.discriminatedUnion("kind", [
  z.object({ ...faction, ...turn, kind: z.literal("open") }),
  z.object({ ...faction, ...turn, kind: z.literal("reopen"), revision: whole.exactOptional() }),
  z.object({ ...faction, ...turn, kind: z.enum(["pause", "resume"]) }),
  z.object({ ...saved, kind: z.literal("save-orders") }),
  z.object({ ...saved, kind: z.literal("end-turn") }),
  z.object({
    ...faction,
    ...turn,
    body: draftBody,
    draftId: id.exactOptional(),
    kind: z.literal("draft-treaty"),
    revision: whole.exactOptional()
  }),
  z.object({ ...faction, ...turn, draftId: id, kind: z.literal("mark-treaty"), mark: z.enum(marks), revision: whole }),
  z.object({ ...faction, ...turn, draftId: id, kind: z.literal("abandon-treaty") }),
  z.object({
    ...faction,
    ...turn,
    agreementId: id,
    how: z.enum(["notice", "now"]),
    kind: z.literal("end-agreement"),
    undo: z.literal(true).exactOptional()
  }),
  z.object({
    ...faction,
    ...turn,
    against: id,
    drop: z.literal(true).exactOptional(),
    kind: z.literal("war-case"),
    undo: z.literal(true).exactOptional()
  }),
  z.object({ ...faction, ...turn, channel: id, kind: z.literal("chat-say"), text, to: id.exactOptional() }),
  z.object({
    ...faction,
    ...turn,
    channel: id,
    intent: z.enum(chatIntents),
    kind: z.literal("chat-ask"),
    subject: id.exactOptional(),
    to: id.exactOptional()
  }),
  z.object({
    ...faction,
    ...turn,
    kind: z.literal("chat-open-group"),
    members: z.array(id).min(2).max(submissionLimits.members)
  }),
  z.object({ ...faction, ...turn, kind: z.literal("chat-mute"), target: id, undo: z.literal(true).exactOptional() }),
  z.object({ ...faction, ...turn, channel: id, id, kind: z.literal("chat-report"), reason: z.enum(reportReasons) })
]);

/** Every order, project, mission and leg kind must be in the schema, or this fails to compile. */
type Parsed = z.infer<typeof order>;
type SameKinds<A extends { readonly kind: string }, B extends { readonly kind: string }> = [A["kind"]] extends [
  B["kind"]
]
  ? [B["kind"]] extends [A["kind"]]
    ? true
    : never
  : never;
type SameTypes<A extends { readonly type: string }, B extends { readonly type: string }> = [A["type"]] extends [
  B["type"]
]
  ? [B["type"]] extends [A["type"]]
    ? true
    : never
  : never;
/** Compile-time only. */
export const schemaCoverage: readonly [
  SameTypes<z.infer<typeof clause>, Clause>,
  (typeof clauseTypes)[number] extends z.infer<typeof clause>["type"] ? true : never,
  SameKinds<Parsed, Order>,
  SameKinds<z.infer<typeof project>, BuildProject>,
  SameKinds<z.infer<typeof mission>, AirMission>,
  SameKinds<z.infer<typeof leg>, MoveLeg>,
  SameKinds<z.infer<typeof commandSchema>, PlayerCommand>
] = [true, true, true, true, true, true, true];

export function parseCommand(
  input: unknown
): { readonly ok: true; readonly command: PlayerCommand } | { readonly ok: false; readonly refusal: GameRefusal } {
  // A hostile object can throw from a getter; that is a refusal like any other, never an exception.
  const parsed = attempt(input);
  // The ids are plain strings until the service looks them up; unknown ones are refused there.
  return parsed.success
    ? { command: parsed.data as unknown as PlayerCommand, ok: true }
    : { ok: false, refusal: { code: "malformed" } };
}

function attempt(input: unknown): ReturnType<typeof commandSchema.safeParse> | { readonly success: false } {
  try {
    return commandSchema.safeParse(input);
  } catch {
    return { success: false };
  }
}
