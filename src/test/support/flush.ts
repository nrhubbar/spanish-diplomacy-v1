/** Lets every promise already queued run to the end, without waiting on the real clock. */
export async function flushPromises(): Promise<void> {
  await new Promise<void>((resolve) => {
    setImmediate(resolve);
  });
}
