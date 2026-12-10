import type { Brand } from "../../engine/ids";

type Unkey<Key> = Key extends Brand<string, string> ? string : Key;

/** `undefined` where the field is optional: Zod leaves an absent optional field as `undefined`. */
type MaybeAbsent<Value, Key extends keyof Value> = object extends Pick<Value, Key> ? undefined : never;

/**
 * An engine type with its id brands taken off, keys included: what a schema's parsed output
 * looks like before the loader stamps the ids.
 */
export type Unbranded<Value> =
  Value extends Brand<string, string>
    ? string
    : Value extends ReadonlyMap<unknown, unknown>
      ? Value
      : Value extends readonly (infer Item)[]
        ? readonly Unbranded<Item>[]
        : Value extends object
          ? { readonly [Key in keyof Value as Unkey<Key>]: Unbranded<Value[Key]> | MaybeAbsent<Value, Key> }
          : Value;

/**
 * A validated block as the engine type it fills. The compiler checks that the parsed shape
 * matches the engine type but for the brands; the brands are stamped here, once the loader's
 * checks have tied every id to a record.
 */
export function stampIds<Engine>(parsed: Unbranded<Engine>): Engine {
  return parsed as Engine;
}
