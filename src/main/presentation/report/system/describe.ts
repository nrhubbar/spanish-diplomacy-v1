import type { DiplomacyTurnOutcome, ManifestTurnOutcome, SystemOutcome, TurnOutcome } from "../../../engine/types";
import { airLines } from "./air";
import { battleSidesLines } from "./battleSides";
import { contestedLines } from "./contested";
import { treatyLine } from "../../diplomacy/treatyWords";
import { economyLines } from "./economy";
import { generalsLines } from "./generals";
import type { ReportLineContext, ReportLines } from "./lines";
import { manifestOutcomeKinds, manifestWords } from "../../manifest/registry";
import { moraleLines } from "./morale";
import { movementLines } from "./movement";
import { recruitmentLines } from "./recruitment";
import { weatherLines } from "./weather";

export type { ReportLineContext } from "./lines";

/**
 * Report lines for the outcomes, one file per area under `systemText/` to mirror
 * `engine/types/outcomes/`, so each slice edits only its own file. Each area gives one function
 * per kind, which receives the whole typed outcome and the report's context (`systemText/lines.ts`).
 * The join fails to compile when a kind has no line.
 */
/** Manifest report lines, written in `systemText/manifest.ts`, which loads with the first scenario that has Manifesting. */
const manifestDelegates = Object.fromEntries(
  manifestOutcomeKinds.map((kind) => [
    kind,
    (outcome: never, context: ReportLineContext): string =>
      (manifestWords()?.lines[kind] as ((o: never, c: ReportLineContext) => string) | undefined)?.(outcome, context) ??
      ""
  ])
) as ReportLines<ManifestTurnOutcome>;

const systemLines = {
  ...airLines,
  ...battleSidesLines,
  ...contestedLines,
  ...economyLines,
  ...generalsLines,
  ...manifestDelegates,
  ...moraleLines,
  ...movementLines,
  ...recruitmentLines,
  ...weatherLines
} satisfies ReportLines<Exclude<SystemOutcome, DiplomacyTurnOutcome>>;

/** Treaty outcomes are worded by lines that load on their own (`diplomacyWords.ts`). */
const treatyKinds: Readonly<Record<DiplomacyTurnOutcome["kind"], true>> = {
  "crisis-ended": true,
  "crisis-started": true,
  "treaty-action": true,
  "treaty-announced": true,
  "treaty-ended": true,
  "treaty-failed": true,
  "treaty-item": true,
  "treaty-payment": true,
  "treaty-payment-missed": true,
  "treaty-signed": true,
  "notice-given": true,
  "pact-ended": true,
  "pact-formed": true,
  "pact-left": true,
  "passage-revoked": true,
  "promise-broken": true,
  "statement-broken": true,
  "ultimatum-answered": true,
  "ultimatum-orders": true,
  "war-case": true,
  "war-declared": true,
  "war-ended": true
};

/** Every outcome kind, for checks that each one is shown somewhere in the report. */
export const systemOutcomeKinds = [
  ...Object.keys(systemLines),
  ...Object.keys(treatyKinds)
] as readonly SystemOutcome["kind"][];

export function isSystemOutcome(outcome: TurnOutcome): outcome is SystemOutcome {
  return outcome.kind in systemLines || outcome.kind in treatyKinds;
}

/** One report sentence for a outcome, with names and amounts. */
export function describeSystemOutcome(outcome: SystemOutcome, context: ReportLineContext): string {
  if (outcome.kind in treatyKinds) return treatyLine(outcome as DiplomacyTurnOutcome, context);
  // Each line is typed for its own kind; the lookup by `outcome.kind` keeps them matched.
  const line = systemLines[outcome.kind as keyof typeof systemLines] as (
    owned: SystemOutcome,
    at: ReportLineContext
  ) => string;
  return line(outcome, context);
}
