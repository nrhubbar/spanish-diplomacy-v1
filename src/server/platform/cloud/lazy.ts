/**
 * A port whose adapter is built at its first call. The adapter's module (and the AWS SDK behind
 * it) is loaded then, not when the Lambda starts, so a Lambda that never touches a port (the
 * authorizer never reads the table) does not pay for it. Every method of the ports this is used
 * for returns a promise; a method that does not exist on the adapter is a bug found at the call.
 */
export function lazyPort<T extends object>(load: () => Promise<T>): T {
  let real: Promise<T> | undefined;
  const loaded = (): Promise<T> =>
    (real ??= load().catch((error: unknown) => {
      real = undefined; // A failed load is tried again at the next call.
      throw error;
    }));
  return new Proxy(
    {},
    {
      get: (_target, name) =>
        typeof name === "string" && name !== "then"
          ? async (...args: unknown[]) => {
              const method = ((await loaded()) as Record<string, ((...rest: unknown[]) => unknown) | undefined>)[name];
              if (typeof method !== "function") throw new Error(`The adapter has no method "${name}".`);
              return method(...args);
            }
          : undefined
    }
  ) as T;
}
