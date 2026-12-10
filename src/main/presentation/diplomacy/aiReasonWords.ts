import type { FactionId, Scenario } from "../../engine/types";
import { t } from "../../i18n";
import "../../i18n/en/summary";
import type { Reason, ReasonRecord, Suggestion } from "../../engine/types";
import type { ReasonContext } from "./aiReasons";

/**
 * The way into the computer players' treaty words, which load on their own so they stay out of the
 * first load (like `diplomacyWords.ts`). A screen that shows a score calls `loadAiDiplomacyWords()`
 * and shows again when it resolves; until then a line reads as plain "Their reasons".
 */
interface Words {
  readonly headline: (context: ReasonContext, reasons: readonly Reason[]) => string;
  readonly reason: (context: ReasonContext, reason: Reason) => string;
  readonly record: (scenario: Scenario, breaker: FactionId, record: ReasonRecord) => string;
  readonly suggestion: (context: ReasonContext, suggestion: Omit<Suggestion, "score">) => string;
}

let loaded: Words | undefined;

export function loadAiDiplomacyWords(): Promise<void> {
  if (loaded !== undefined) return Promise.resolve();
  return Promise.all([import("./aiReasons"), import("./treatyWords").then((words) => words.loadDiplomacyWords())]).then(
    ([words]) => {
      loaded = {
        headline: words.headlineText,
        reason: words.reasonText,
        record: words.recordText,
        suggestion: words.suggestionText
      };
    }
  );
}

export const aiDiplomacyWordsLoaded = (): boolean => loaded !== undefined;

const plain = (): string => t("summary.aiReasons");

export const reasonLine = (context: ReasonContext, reason: Reason): string =>
  loaded?.reason(context, reason) ?? plain();
export const headlineLine = (context: ReasonContext, reasons: readonly Reason[]): string =>
  loaded?.headline(context, reasons) ?? plain();
export const suggestionLine = (context: ReasonContext, suggestion: Omit<Suggestion, "score">): string =>
  loaded?.suggestion(context, suggestion) ?? plain();
export const recordLine = (scenario: Scenario, breaker: FactionId, record: ReasonRecord): string =>
  loaded?.record(scenario, breaker, record) ?? plain();
