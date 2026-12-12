import { HttpResponse, type HttpRequest } from "@smithy/core/protocols";
import { NormalizedSchema } from "@smithy/core/schema";
import type { DocumentType, StaticOperationSchema, StaticStructureSchema } from "@smithy/types";
import * as commands from "./client/commands";
import * as schemas from "./client/schemas/schemas_0";
import { SpanishDiplomacyClient } from "./client/SpanishDiplomacyClient";
import type { operationGroups } from "./operations";

/**
 * The browser side of the API's generated code, behind one function so the app never imports the
 * Smithy runtime itself. `callApi` writes a request with the generated client (smithy-typescript,
 * restJson1), hands the bytes to `send` (the app's own transport: its token, timeout, keepalive and
 * retries), and reads the answer with the generated deserializers: a success holds exactly what the
 * model names, and a refusal's fields come back as the server wrote them. The deserializers take
 * what they are given, so a success is then held to the model's shapes (`fits`: its required
 * members there, of their types), and one that does not fit is `unreadable`, never half used.
 */

type Commands = typeof commands;
export type ApiName = keyof typeof operationGroups;
type CommandOf<Name extends ApiName> = Commands[`${Name}Command` & keyof Commands];
type Output<Name extends ApiName> = Awaited<
  ReturnType<ReturnType<InstanceType<CommandOf<Name>>["resolveMiddleware"]>>
>["output"];

/** A member the model leaves to the engine (an order, a board, a draft body): any JSON. */
export type ApiDocument = DocumentType;

/** What a request for an operation holds, as the model has it. */
export type ApiInput<Name extends ApiName> = InstanceType<CommandOf<Name>>["input"];
/** What a success of an operation holds, as the model has it. */
export type ApiOutput<Name extends ApiName> = Omit<Output<Name>, "$metadata">;

/** Sends a request the client wrote (`path` is `/<Action>`, `body` its JSON) and gives back the status and body text. Throws when nothing came back. */
export type Send = (path: string, body: string) => Promise<{ readonly status: number; readonly text: string }>;

/** A refusal as the server wrote it: its code and what it may carry. */
export interface ApiRefusal {
  readonly code?: unknown;
  readonly refusal?: unknown;
  readonly retryable?: unknown;
  readonly saved?: unknown;
}

export type ApiAnswer<Name extends ApiName> =
  | { readonly kind: "ok"; readonly value: ApiOutput<Name> }
  | { readonly kind: "refused"; readonly status: number; readonly fields: ApiRefusal }
  /** A success that does not read as the model's output. */
  | { readonly kind: "unreadable"; readonly status: number };

const decoder = new TextDecoder();
const encoder = new TextEncoder();
const textOf = (body: unknown): string =>
  typeof body === "string" ? body : body instanceof Uint8Array ? decoder.decode(body) : "";

/** Whether a value has the schema's shape: its required members present, every member of its type. A document is any JSON. */
export function fits(schema: NormalizedSchema, value: unknown): boolean {
  if (schema.isDocumentSchema()) return true;
  if (schema.isStringSchema()) return typeof value === "string";
  if (schema.isNumericSchema()) return typeof value === "number";
  if (schema.isBooleanSchema()) return typeof value === "boolean";
  if (schema.isListSchema()) return Array.isArray(value) && value.every((item) => fits(schema.getValueSchema(), item));
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  if (schema.isMapSchema()) return Object.values(record).every((item) => fits(schema.getValueSchema(), item));
  // The generated schemas list the required members first and count them last.
  const required = (schema.getSchema() as StaticStructureSchema)[6] ?? 0;
  return [...schema.structIterator()].every(([key, member], index) =>
    record[key] === undefined || record[key] === null ? index >= required : fits(member, record[key])
  );
}

/** Lists whose items stand alone: an item that does not fit is left out rather than spoiling the reply (a game this version cannot read). */
const standalone: Partial<Record<ApiName, string>> = { ListGames: "games" };

const outputOf = (name: ApiName): NormalizedSchema =>
  NormalizedSchema.of((schemas as unknown as Record<`${ApiName}$`, StaticOperationSchema>)[`${name}$`][5]);

/** A success read by the deserializer, held to the model: undefined when it does not fit. */
export function readOutput(name: ApiName, output: Record<string, unknown>): Record<string, unknown> | undefined {
  const schema = outputOf(name);
  const list = standalone[name];
  const items = list === undefined ? undefined : output[list];
  const kept =
    list !== undefined && Array.isArray(items)
      ? { ...output, [list]: items.filter((item) => fits(schema.getMemberSchema(list).getValueSchema(), item)) }
      : output;
  return fits(schema, kept) ? kept : undefined;
}

/** Any well-formed endpoint: the requests leave through `send`, which knows the real one. */
const endpoint = "https://api.invalid";

export async function callApi<Name extends ApiName>(
  name: Name,
  input: ApiInput<Name>,
  send: Send
): Promise<ApiAnswer<Name>> {
  const seen: { status: number; thrown?: { readonly error: unknown } } = { status: 0 };
  const client = new SpanishDiplomacyClient({
    endpoint,
    maxAttempts: 1,
    requestHandler: {
      handle: async (request: HttpRequest) => {
        let sent: Awaited<ReturnType<Send>>;
        try {
          // An input with nothing in it is written as no body; the API has always been sent `{}`.
          sent = await send(request.path, textOf(request.body) || "{}");
        } catch (error) {
          seen.thrown = { error };
          throw error;
        }
        seen.status = sent.status;
        return {
          response: new HttpResponse({
            // A copy in this realm's own bytes: the deserializer takes any other kind (a test DOM's) for a stream.
            body: Uint8Array.from(encoder.encode(sent.text)),
            headers: { "content-type": "application/json" },
            statusCode: sent.status
          })
        };
      }
    }
  });
  const Command = commands[`${name}Command` as keyof Commands] as unknown as new (
    input: ApiInput<Name>
  ) => Parameters<typeof client.send>[0];
  try {
    const output: Record<string, unknown> = {
      ...(await client.send(new Command(input)))
    };
    delete output["$metadata"];
    const value = readOutput(name, output);
    return value === undefined
      ? { kind: "unreadable", status: seen.status }
      : { kind: "ok", value: value as ApiOutput<Name> };
  } catch (error) {
    if (seen.thrown !== undefined) throw seen.thrown.error;
    const { status } = seen;
    if (status >= 200 && status < 300) return { kind: "unreadable", status };
    const { code, refusal, retryable, saved } = Object(error) as ApiRefusal;
    return { fields: { code, refusal, retryable, saved }, kind: "refused", status };
  }
}
