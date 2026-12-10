import type { DiplomacyRefusal, DiplomacyTurnOutcome, Scenario } from "../../engine/types";
import { t } from "../../i18n";
import "../../i18n/en/summary";
import type { ReportLineContext, ReportLines } from "../report/system/lines";

/**
 * The way into the treaty words, which load on their own (`presentation/diplomacy/treaties.ts`, the report
 * lines and `i18n/en/diplomacy.ts`), so they stay out of the first load. A screen that shows a
 * treaty calls `loadDiplomacyWords()` and shows again when it resolves; until then a line reads
 * as a plain "Treaties", never as a code.
 */
interface Words {
  readonly lines: ReportLines<DiplomacyTurnOutcome>;
  readonly refusal: (scenario: Scenario, refusal: DiplomacyRefusal) => string;
}

let loaded: Words | undefined;

export function loadDiplomacyWords(): Promise<void> {
  if (loaded !== undefined) return Promise.resolve();
  return Promise.all([import("../report/system/diplomacy"), import("./treaties")]).then(([report, words]) => {
    loaded = { lines: report.diplomacyLines, refusal: words.diplomacyRefusalText };
  });
}

export const diplomacyWordsLoaded = (): boolean => loaded !== undefined;

/** A treaty outcome as a report sentence, or the plain group name until the words have loaded. */
export function treatyLine(outcome: DiplomacyTurnOutcome, context: ReportLineContext): string {
  const line = loaded?.lines[outcome.kind] as
    ((owned: DiplomacyTurnOutcome, at: ReportLineContext) => string) | undefined;
  return line === undefined ? t("summary.group.treaties") : line(outcome, context);
}

/** A treaty refusal in words, or a plain one until the words have loaded. */
export function treatyRefusalText(scenario: Scenario, refusal: DiplomacyRefusal): string {
  return loaded === undefined ? t("summary.treatyRefused") : loaded.refusal(scenario, refusal);
}
