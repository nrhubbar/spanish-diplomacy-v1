import type { ManifestRefusal, ManifestTurnOutcome, Scenario } from "../../engine/types";
import type { ReportLineContext } from "../report/system/lines";

/**
 * Manifest wording is loaded only when a scenario with a `manifest` block is (`manifestWords.ts`),
 * so a game without one never carries it. This is all the first-load code knows of it: the kinds
 * of outcome, and a slot the words fill in when they arrive.
 */
export interface ManifestWords {
  readonly lines: {
    readonly [K in ManifestTurnOutcome["kind"]]: (
      outcome: Extract<ManifestTurnOutcome, { readonly kind: K }>,
      context: ReportLineContext
    ) => string;
  };
  readonly refusal: (scenario: Scenario, refusal: ManifestRefusal) => string;
}

let words: ManifestWords | undefined;

export function registerManifestWords(loaded: ManifestWords): void {
  words = loaded;
}

export function manifestWords(): ManifestWords | undefined {
  return words;
}

/** The outcome kinds a report line is needed for. */
export const manifestOutcomeKinds = [
  "manifest-started",
  "manifest-refused",
  "manifest-progressed",
  "manifest-completed",
  "manifest-waiting",
  "manifest-slot-lost",
  "manifest-tie",
  "manifest-lost",
  "manifest-closed",
  "manifest-rallied",
  "manifest-aid",
  "manifest-granted",
  "manifest-trust",
  "manifest-owed"
] as const satisfies readonly ManifestTurnOutcome["kind"][];
