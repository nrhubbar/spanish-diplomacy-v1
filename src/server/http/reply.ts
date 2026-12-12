import { refusalStatuses } from "../../api/operations";
import type { Reply } from "./types";

/** A refusal code the model names: each error's `code` enum in model/errors.smithy. */
export type RefusalCode = keyof typeof refusalStatuses;

/** A code's HTTP status, from the model (the `@httpError` of the error that holds it). */
export const statusOfCode = (code: RefusalCode): number => refusalStatuses[code];

/** A refusal: its code, and for some codes the engine's reason (`refusal`). `busy` says it may be tried again. */
export function refuse(code: RefusalCode, detail?: unknown): Reply {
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
