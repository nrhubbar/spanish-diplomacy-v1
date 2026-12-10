import { requireFaction, requireTerritory } from "../../engine/lookup";
import type { FactionId, Scenario } from "../../engine/types";
import type { Clause } from "../../engine/types";
import { formatList, t } from "../../i18n";
import "../../i18n/en/aiDiplomacy";
import type { Reason, ReasonRecord, Suggestion } from "../../engine/types";
import { clauseText } from "./treaties";

/**
 * The computer players' treaty reasons in words. The engine and the AI say codes and numbers; these
 * are the only places the sentences are written. `you` is the side reading, so the words can say
 * "you"; no id reaches the screen. It loads with the treaty words (`aiDiplomacyWords.ts`).
 */

export interface ReasonContext {
  /** The clauses of the draft the reasons are about, so a clause line can say which one. */
  readonly clauses?: readonly Clause[];
  readonly scenario: Scenario;
  /** The side that reads the words. */
  readonly you?: FactionId;
}

const side = (context: ReasonContext, id: FactionId): string => requireFaction(context.scenario, id).name;

/** One reason as a sentence, from the computer's point of view. */
export function reasonText(context: ReasonContext, reason: Reason): string {
  const gain = reason.amount >= 0;
  const named = reason.side === undefined ? "" : side(context, reason.side);
  const yours = reason.side !== undefined && reason.side === context.you;
  const clause = reason.clause === undefined ? undefined : context.clauses?.[reason.clause];
  switch (reason.code) {
    case "clause":
      return clause === undefined
        ? t(gain ? "aiDiplomacy.termsGain" : "aiDiplomacy.termsCost")
        : t(gain ? "aiDiplomacy.clauseGain" : "aiDiplomacy.clauseCost", {
            clause: clauseText(context.scenario, clause)
          });
    case "want":
      return reason.place === undefined
        ? t(gain ? "aiDiplomacy.wantGainAnywhere" : "aiDiplomacy.wantCostAnywhere")
        : t(gain ? "aiDiplomacy.wantGain" : "aiDiplomacy.wantCost", {
            place: requireTerritory(context.scenario, reason.place).name
          });
    case "promise-trust":
      return gain
        ? t("aiDiplomacy.trustSide", { side: named })
        : yours
          ? t("aiDiplomacy.distrustYou")
          : t("aiDiplomacy.distrustSide", { side: named });
    case "breach-risk":
      return t("aiDiplomacy.brokenBefore", { side: named });
    case "veto-wary":
      return yours ? t("aiDiplomacy.waryYou") : t("aiDiplomacy.warySide", { side: named });
    case "veto-gift-cap":
      return t("aiDiplomacy.giftCap");
    case "veto-pact":
      return reason.side === undefined ? t("aiDiplomacy.private") : t("aiDiplomacy.pactAlly", { side: named });
    case "private":
      return t("aiDiplomacy.private");
    case "veto-poor":
      return t("aiDiplomacy.poor");
    case "veto-keep":
      return t("aiDiplomacy.keepGround");
    case "veto-victory":
      return t("aiDiplomacy.victory", { side: named });
    case "veto-duty":
      return t("aiDiplomacy.duty");
    case "repeat-refuse":
      return t("aiDiplomacy.repeatRefuse", { side: named });
    case "war":
      return yours ? t("aiDiplomacy.atWarYou") : t("aiDiplomacy.atWarSide", { side: named });
    case "leader-gain":
      return t("aiDiplomacy.leaderGain", { side: named });
    case "leader-cold":
      return t("aiDiplomacy.leaderCold", { side: named });
    case "leader-aimed":
      return t("aiDiplomacy.leaderAimed", { side: named });
    case "patron":
      return t("aiDiplomacy.patron", { side: named });
    case "margin":
      return t("aiDiplomacy.margin");
    case "talk":
      return t(gain ? "aiDiplomacy.talkWarm" : "aiDiplomacy.talkCool");
    case "war-avoided":
      return t("aiDiplomacy.warAvoided", { side: named });
    case "bluff-called":
      return t("aiDiplomacy.bluffCalled", { side: named });
    case "repeat-demand":
      return t("aiDiplomacy.repeatDemand", { side: named });
  }
}

/** The one line that says why a draft is refused: its worst reason, or that you ask for more than you offer. */
export function headlineText(context: ReasonContext, reasons: readonly Reason[]): string {
  const worst = [...reasons].sort((a, b) => a.amount - b.amount)[0];
  if (worst === undefined || worst.amount >= 0) return t("aiDiplomacy.signs");
  const askedMore = worst.code === "clause" || worst.code === "want";
  return askedMore &&
    reasons.filter(
      (reason) => reason.amount < 0 && reason.code !== "clause" && reason.code !== "want" && reason.code !== "margin"
    ).length === 0
    ? t("aiDiplomacy.askMore")
    : reasonText(context, worst);
}

/** A suggested change as a sentence. */
export function suggestionText(context: ReasonContext, suggestion: Omit<Suggestion, "score">): string {
  const { edit } = suggestion;
  switch (suggestion.code) {
    case "add-payment":
      return t("aiDiplomacy.addPayment", {
        clause: clauseText(context.scenario, (edit as { readonly clause: Clause }).clause)
      });
    case "raise-payment":
      return t("aiDiplomacy.raisePayment", {
        clause: clauseText(context.scenario, (edit as { readonly clause: Clause }).clause)
      });
    case "drop-clause": {
      const dropped = context.clauses?.[(edit as { readonly index: number }).index];
      return dropped === undefined
        ? t("aiDiplomacy.termsCost")
        : t("aiDiplomacy.dropClause", { clause: clauseText(context.scenario, dropped) });
    }
    case "longer":
      return t("aiDiplomacy.longer", { turns: edit.kind === "lifetime" ? edit.lifetime : suggestion.body.lifetime });
    case "shorter":
      return t("aiDiplomacy.shorter", { turns: edit.kind === "lifetime" ? edit.lifetime : suggestion.body.lifetime });
    case "add-promise":
      return t("aiDiplomacy.addPromise", {
        clause: clauseText(context.scenario, (edit as { readonly clause: Clause }).clause)
      });
    case "add-trade":
      return t("aiDiplomacy.addTrade", {
        clause: clauseText(context.scenario, (edit as { readonly clause: Clause }).clause)
      });
    case "add-books":
      return t("aiDiplomacy.addBooks", {
        clause: clauseText(context.scenario, (edit as { readonly clause: Clause }).clause)
      });
  }
}

/** What a computer decided about an agreement, in plain words, for the report after the fact. */
export function recordText(scenario: Scenario, breaker: FactionId, record: ReasonRecord): string {
  const who = requireFaction(scenario, breaker).name;
  const others = formatList(record.against.map((id) => requireFaction(scenario, id).name));
  const place = record.place === undefined ? undefined : requireTerritory(scenario, record.place).name;
  switch (record.kind) {
    case "kept":
      return place === undefined
        ? t("aiDiplomacy.keptWordAnywhere", { others, side: who })
        : t("aiDiplomacy.keptWord", { others, place, side: who });
    case "broke":
      return place === undefined || record.gain === 0
        ? t("aiDiplomacy.brokeWordAnywhere", { others, side: who })
        : t("aiDiplomacy.brokeWord", { others, place, side: who });
    case "noticed":
      return t("aiDiplomacy.gaveNotice", { side: who });
  }
}

/** A faction's one-line outlook for the screens, from its motives: no ids. */
export const outlookText = (scenario: Scenario, factionId: FactionId): string =>
  scenario.ai.diplomacy?.factions[factionId]?.outlook ?? "";
