/**
 * Ends a switch over a closed union: the compiler fails the call when a case is missing, and
 * a value that slips past the types at run time (an old saved order) fails loudly.
 */
export function assertNever(value: never, what: string): never {
  throw new Error(`Invariant violated: unhandled ${what} ${JSON.stringify(value)}.`);
}
