/**
 * Every refusal code the API may return, with the HTTP status it must come with. A reply whose
 * code is not here, or whose status is not the one here, fails the run (see recorder.ts): a new
 * code or a changed status is a contract change somebody must choose on purpose, here.
 *
 * `reachable: false` codes cannot be provoked from outside (they need a broken store or an old
 * game record); `why` says so.
 */
export interface CodeInfo {
  readonly reachable: boolean;
  readonly status: number | readonly number[];
  readonly why?: string;
}

export const codes: Readonly<Record<string, CodeInfo>> = {
  // Before any action runs
  unauthorized: { reachable: true, status: 401 },
  "unknown-action": { reachable: true, status: [404, 405] },
  malformed: { reachable: true, status: [400, 413] },
  // Who you are to the game
  "unknown-game": { reachable: true, status: 404 },
  "not-host": { reachable: true, status: 403 },
  "not-your-seat": { reachable: true, status: 403 },
  // The lobby
  "not-lobby": { reachable: true, status: 409 },
  "not-ready": { reachable: true, status: 409 },
  "in-lobby": { reachable: true, status: 409 },
  "not-started": { reachable: true, status: 409 },
  "unknown-seat": { reachable: true, status: 409 },
  "seat-taken": { reachable: true, status: 409 },
  "request-pending": { reachable: true, status: 409 },
  "no-request": { reachable: true, status: 409 },
  // Playing
  "game-stopped": { reachable: true, status: 409 },
  "game-ended": { reachable: true, status: 409 },
  "wrong-turn": { reachable: true, status: 409 },
  "wrong-revision": { reachable: true, status: 409 },
  "stale-revision": { reachable: true, status: 409 },
  "bad-orders": { reachable: true, status: 409 },
  "turn-ended": { reachable: true, status: 409 },
  "too-many-changes": { reachable: true, status: 409 },
  "deadline-passed": { reachable: true, status: 409 },
  "cannot-pause": { reachable: true, status: 409 },
  // Treaties: the engine's own reason rides in `refusal`; two reasons are codes of their own too
  "bad-treaty": { reachable: true, status: 409 },
  "draft-changed": { reachable: true, status: 409 },
  "party-committed": { reachable: true, status: 409 },
  "draft-limit": { reachable: true, status: 429 },
  "bad-chat": { reachable: true, status: 409 },
  "chat-limit": { reachable: true, status: 429 }, // Push subscriptions
  "endpoint-not-allowed": { reachable: true, status: 409 },
  "too-many-subscriptions": { reachable: true, status: 409 },
  unavailable: { reachable: false, status: 409, why: "needs a server with no push store" },
  // Not provokable from outside
  busy: { reachable: false, status: 503, why: "needs three lost save races in a row" },
  internal: { reachable: false, status: 500, why: "needs the server to throw" },
  "version-mismatch": { reachable: false, status: 409, why: "needs a game saved by older rules" }
};

export const statusMatches = (code: string, status: number): boolean => {
  const expected = codes[code]?.status;
  return expected !== undefined && (typeof expected === "number" ? expected === status : expected.includes(status));
};
