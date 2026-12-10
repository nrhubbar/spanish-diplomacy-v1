/**
 * The local dev servers' test seams (scripts/dev-server.ts, DEV_TEST_SEAMS): what a test reads of
 * the deadline sweep, and holding it. Local only: a deployed stage has none of them.
 */

interface Sweeps {
  readonly finished: number;
  readonly paused: boolean;
}

async function sweepsAt(baseUrl: string, init?: RequestInit): Promise<Sweeps> {
  const response = await fetch(`${baseUrl}/dev/sweeps`, init);
  if (!response.ok) throw new Error(`${baseUrl}/dev/sweeps answered HTTP ${String(response.status)}.`);
  return (await response.json()) as Sweeps;
}

/** Holds the server's sweep (no pass starts) or lets it run again. A pass already under way finishes. */
export async function holdSweeps(baseUrl: string, paused: boolean): Promise<void> {
  await sweepsAt(baseUrl, { body: JSON.stringify({ paused }), method: "POST" });
}

/**
 * Waits until a whole sweep pass has run since this call: two more passes finished, since the one
 * under way may have started before. Polls; fails after `timeoutMs` rather than waiting for ever.
 */
export async function afterWholeSweep(baseUrl: string, timeoutMs = 15_000): Promise<void> {
  const { finished } = await sweepsAt(baseUrl);
  const until = Date.now() + timeoutMs;
  while ((await sweepsAt(baseUrl)).finished < finished + 2) {
    if (Date.now() > until) throw new Error(`No whole sweep ran on ${baseUrl} within ${String(timeoutMs)} ms.`);
    await new Promise((done) => setTimeout(done, 50));
  }
}
