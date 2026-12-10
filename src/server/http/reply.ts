import type { Reply } from "./types";

/** HTTP statuses for the codes that are not a plain conflict (409). */
const statuses: Readonly<Record<string, number>> = {
  busy: 503,
  "chat-limit": 429,
  "draft-limit": 429,
  internal: 500,
  malformed: 400,
  "not-host": 403,
  "not-your-seat": 403,
  "unknown-action": 404,
  "unknown-game": 404
};

export const statusOfCode = (code: string): number => statuses[code] ?? 409;

/** A refusal: its code, and for some codes the engine's reason (`refusal`). `busy` says it may be tried again. */
export function refuse(code: string, detail?: unknown): Reply {
  return {
    body: {
      code,
      ...(detail === undefined ? {} : { refusal: detail }),
      ...(code === "busy" ? { retryable: true } : {})
    },
    status: statusOfCode(code)
  };
}

export const ok = (body: unknown): Reply => ({ body, status: 200 });

export const isReply = (value: unknown): value is Reply =>
  typeof value === "object" && value !== null && "status" in value && "body" in value;

/** The same JSON whatever order its keys came in: how a repeat is told from a change. */
export const canonical = (value: unknown): string =>
  JSON.stringify(value, (_key, item: unknown) =>
    typeof item === "object" && item !== null && !Array.isArray(item)
      ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => a.localeCompare(b)))
      : item
  );
