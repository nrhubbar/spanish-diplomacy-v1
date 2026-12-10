import { statusMatches, codes } from "./codes";
import { scanForLeaks } from "./leaks";

/**
 * Every reply the driver gets passes through `observe`. Two run-wide rules are checked on all of
 * them, in whatever suite and whatever the test was about, and collected here; setup.ts fails the
 * test that was running when one is found:
 *  1. no reply carries entropy, seed-like keys or raw bytes (leaks.ts);
 *  2. a refusal code is one the table in codes.ts knows, with the status the table says.
 */
const problems: string[] = [];
const seen = new Map<string, number>();

export interface Observed {
  readonly action: string;
  readonly body: unknown;
  readonly status: number;
}

/** API Gateway answers for itself, before any Lambda, with `{"message": "..."}`: no token, no route, too large, throttled. */
const fromGateway = (body: unknown, status: number): boolean =>
  [401, 403, 404, 405, 413, 429].includes(status) &&
  typeof body === "object" &&
  body !== null &&
  Object.keys(body).length === 1 &&
  typeof (body as { message?: unknown }).message === "string";

export function observe({ action, body, status }: Observed): void {
  for (const leak of scanForLeaks(body)) problems.push(`${action} (HTTP ${String(status)}): ${leak}`);
  const code = typeof body === "object" && body !== null ? (body as { code?: unknown }).code : undefined;
  if (typeof code === "string") {
    seen.set(code, (seen.get(code) ?? 0) + 1);
    if (!(code in codes))
      problems.push(
        `${action}: the server returned the code "${code}" (HTTP ${String(status)}), which the code table does not know. Add it to integration/support/codes.ts if it is meant.`
      );
    else if (!statusMatches(code, status))
      problems.push(
        `${action}: code "${code}" came with HTTP ${String(status)}, the table says ${JSON.stringify(codes[code]?.status)}`
      );
  } else if (status >= 400 && !fromGateway(body, status))
    problems.push(`${action}: HTTP ${String(status)} with no code in the body`);
}

/** Takes and clears what has gone wrong since the last call. */
export function takeProblems(): string[] {
  return problems.splice(0);
}

/** How often each refusal code has been seen in this process. */
export const codesSeen = (): ReadonlyMap<string, number> => seen;

const heard = new Map<string, string[]>();

/** What each person (by label) was sent, as text, in order: a suite reads it to prove what a seat never received. */
export function hear(label: string, reply: Observed): void {
  heard.set(label, [
    ...(heard.get(label) ?? []),
    JSON.stringify({ action: reply.action, body: reply.body, status: reply.status })
  ]);
}

/** Everything one person was sent so far in this process (replies only; socket frames are read from their own watch). */
export const heardBy = (label: string): string => (heard.get(label) ?? []).join("\n");
