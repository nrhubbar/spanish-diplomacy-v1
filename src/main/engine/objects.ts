/**
 * Small typed helpers for the engine's immutable records and lists, so rule code never needs to
 * cast a copy back to its own type.
 */

/** A list known to hold at least one entry, so its first entry is never undefined. */
export type NonEmptyArray<Item> = readonly [Item, ...Item[]];

/** Narrows a list to a non-empty one. */
export function isNonEmpty<Item>(items: readonly Item[]): items is NonEmptyArray<Item> {
  return items.length > 0;
}

/** Maps a non-empty list, keeping it non-empty. */
export function mapNonEmpty<Item, Result>(
  items: NonEmptyArray<Item>,
  map: (item: Item) => Result
): NonEmptyArray<Result> {
  const [first, ...rest] = items;
  return [map(first), ...rest.map(map)];
}

/**
 * A copy of a record without the named keys. The remaining keys keep their order, so a copy
 * serializes as the record it came from would have without them.
 */
export function omit<Value extends object, Key extends keyof Value>(
  value: Value,
  ...keys: readonly Key[]
): Omit<Value, Key> {
  const dropped = new Set<PropertyKey>(keys);
  // Every key but the dropped ones is copied: the result is the record less those keys.
  return Object.fromEntries(Object.entries(value).filter(([key]) => !dropped.has(key))) as Omit<Value, Key>;
}

/** Every field of a record named, optional ones as possibly undefined, so none can be forgotten. */
export type AllFields<Value> = { readonly [Key in keyof Required<Value>]: Value[Key] | undefined };

/**
 * The record with its undefined fields left out, as optional fields are stored: a field absent
 * and a field set to undefined would serialize the same but compare differently.
 */
export function withoutUndefined<Value extends object>(fields: AllFields<Value>): Value {
  // An absent optional field is what `Value` allows; every present field keeps its own type.
  return Object.fromEntries(Object.entries(fields).filter(([, field]) => field !== undefined)) as Value;
}
