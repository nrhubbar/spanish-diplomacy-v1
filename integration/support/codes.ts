import { refusalStatuses } from "../../src/api/operations";

/**
 * Every refusal code the API may return, with the HTTP status it must come with. A reply whose
 * code is not here, or whose status is not the one here, fails the run (see recorder.ts).
 *
 * The codes and their statuses come from the Smithy model (`model/errors.smithy`, through the
 * generated `src/api/operations.ts`): a new code or a changed status is a model change, made on
 * purpose there. This file adds only what the model can't say: the codes the gateway answers
 * before the model runs, the extra statuses the gateway may use, and which codes a caller can't
 * provoke from outside.
 *
 * `reachable: false` codes cannot be provoked from outside (they need a broken store or an old
 * game record); `why` says so.
 */
export interface CodeInfo {
  readonly reachable: boolean;
  readonly status: number | readonly number[];
  readonly why?: string;
}

/** Answered before any action runs, or with more than the model's status. */
const transport: Readonly<Record<string, readonly number[]>> = {
  unauthorized: [401],
  "unknown-action": [404, 405],
  malformed: [400, 413]
};

const unreachable: Readonly<Record<string, string>> = {
  unavailable: "needs a server with no push store",
  "setting-up": "needs a call to land before the setup job finishes",
  "game-stuck": "needs a job to fail every retry",
  busy: "needs three lost save races in a row",
  internal: "needs the server to throw",
  "version-mismatch": "needs a game saved by older rules"
};

const fromModel = Object.entries(refusalStatuses).map(([code, status]): [string, CodeInfo] => {
  const why = unreachable[code];
  const statuses = transport[code];
  return [code, { reachable: why === undefined, status: statuses ?? status, ...(why === undefined ? {} : { why }) }];
});

export const codes: Readonly<Record<string, CodeInfo>> = Object.fromEntries([
  ...fromModel,
  ...Object.entries(transport)
    .filter(([code]) => !(code in refusalStatuses))
    .map(([code, status]): [string, CodeInfo] => [code, { reachable: true, status }])
]);

export const statusMatches = (code: string, status: number): boolean => {
  const expected = codes[code]?.status;
  return expected !== undefined && (typeof expected === "number" ? expected === status : expected.includes(status));
};
