import { HttpRequest } from "@smithy/core/protocols";
import { NormalizedSchema } from "@smithy/core/schema";
import type { ServerOperation } from "@smithy/server-common";
import type { StaticOperationSchema } from "@smithy/types";
import { operationGroups } from "./operations";
import { createSpanishDiplomacyHandler, type SpanishDiplomacyHandlerOptions } from "./server";
import * as schemas from "./server/schemas/schemas_0";

/**
 * The server side of the API's generated code, behind one function so the server never imports the
 * Smithy runtime itself. `createServe` wraps the generated handler (smithy-typescript, restJson1,
 * schema mode): it reads a request by its operation's input shape (members the model does not name
 * are dropped), validates it (types, required members, lengths, ranges, patterns), calls `run`, and
 * writes what `run` returns by the output shape, so a success holds exactly what the model names.
 */

type Operations = SpanishDiplomacyHandlerOptions["handlers"];
export type OperationName = keyof Operations;
/** An operation's request, as the generated server reads it. */
export type OperationInput<Name extends OperationName> = Parameters<Operations[Name]>[0];
/** An operation's success, as the model has it. */
export type OperationOutput<Name extends OperationName> = Awaited<ReturnType<Operations[Name]>>;

/** What the generated server answered: its status, and the success body as JSON text. */
export interface Served {
  readonly body: string;
  readonly status: number;
}

/** `run` answers an operation (with what the model's output shape names) or throws to give no success. */
export type Run<Context> = (name: OperationName, input: object, context: Context) => Promise<unknown>;

const contextKey = Symbol("context");

/**
 * The value cut to what the schema names, with absent members for nulls. The generated reader keeps
 * every member of a body that carries a `__type` string, and passes nulls through in lists of
 * structures: the handlers take only what the model says, never more.
 */
export function modelled(schema: NormalizedSchema, value: unknown): unknown {
  if (Array.isArray(value))
    return schema.isListSchema() ? value.map((item) => modelled(schema.getValueSchema(), item)) : value;
  if (typeof value !== "object" || value === null || !schema.isStructSchema()) return value;
  const record = value as Readonly<Record<string, unknown>>;
  const kept: Record<string, unknown> = {};
  for (const [key, member] of schema.structIterator())
    if (record[key] !== undefined && record[key] !== null) kept[key] = modelled(member, record[key]);
  return kept;
}

const inputOf = (name: OperationName): NormalizedSchema =>
  NormalizedSchema.of((schemas as unknown as Record<`${OperationName}$`, StaticOperationSchema>)[`${name}$`][4]);

const text = new TextDecoder();
/** A response body as text: the generated server writes a string or bytes, and nothing for an empty success. */
export const bodyText = (body: unknown): string =>
  typeof body === "string" ? body : body instanceof Uint8Array ? text.decode(body) : "";

export function createServe<Context>(
  run: Run<Context>
): (name: OperationName, json: string, context: Context) => Promise<Served> {
  const operation =
    (name: OperationName): ServerOperation<object, unknown> =>
    (input, request) =>
      run(name, modelled(inputOf(name), input) as object, request.userAttributes.get(contextKey) as Context);
  const handlers = Object.fromEntries(
    (Object.keys(operationGroups) as OperationName[]).map((name) => [name, operation(name)])
  ) as unknown as Operations;
  const service = createSpanishDiplomacyHandler({ handlers });
  return async (name, json, context) => {
    const response = await service.handle({
      identity: {},
      request: new HttpRequest({
        body: json,
        headers: { "content-type": "application/json" },
        method: "POST",
        path: `/${name}`
      }),
      userAttributes: new Map([[contextKey, context]])
    });
    return { body: bodyText(response.body), status: response.statusCode };
  };
}
