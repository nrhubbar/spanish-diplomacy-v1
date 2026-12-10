import { requireFaction, requireTerritory } from "../../../engine/lookup";
import type {
  Breach,
  Clause,
  DiplomacyRefusal,
  FactionId,
  GameState,
  LedgerEntry,
  PactType,
  Scenario
} from "../../../engine/types";
import { diplomacyOf } from "../../../engine/diplomacy/state";
import { formatList, t } from "../../../i18n";
import "../../../i18n/en/diplomacyScreen";
import { camel } from "./camel";
import { clauseText, clausesText, diplomacyRefusalText } from "../../diplomacy/treaties";
import { type Choice, choiceOf } from "./clauseKit";
import type { Stance } from "./model";

/** The Diplomacy screen's sentences, from codes and the scenario. No id reaches a player. */

export const sideName = (scenario: Scenario, id: FactionId): string => requireFaction(scenario, id).name;
export const sideNames = (scenario: Scenario, ids: readonly FactionId[]): string =>
  formatList(ids.map((id) => sideName(scenario, id)));

export const stanceWord = (stance: Stance): string => t(`diplomacyScreen.stance.${stance}`);
export const trustWords = (trust: number): string => t("diplomacyScreen.trust", { trust });
export const turnsWord = (count: number): string => t("diplomacyScreen.turns", { count });
export const choiceName = (choice: Choice): string => t(`diplomacyScreen.choice.${camel(choice)}`);
export const clauseName = (clause: Clause): string => choiceName(choiceOf(clause));
export const pactTypeWord = (type: PactType): string => t(`diplomacyScreen.pactType.${camel(type)}`);

/** A clause in a sentence; the engine's own words. */
export const sentence = (scenario: Scenario, clause: Clause): string => clauseText(scenario, clause);
export const sentences = (scenario: Scenario, clauses: readonly Clause[]): string => clausesText(scenario, clauses);

/** Why the engine refuses a draft, in place. */
export const refusalWords = (scenario: Scenario, refusal: DiplomacyRefusal): string =>
  diplomacyRefusalText(scenario, refusal);

const signed = (change: number): string => (change > 0 ? `+${String(change)}` : `−${String(Math.abs(change))}`);

/** One named line of the public ledger, as a sentence and the change it made. */
export function ledgerLine(
  scenario: Scenario,
  entry: LedgerEntry
): { readonly change: string; readonly text: string; readonly turn: string } {
  const from = entry.from === undefined ? "" : sideName(scenario, entry.from);
  const to = entry.to === undefined ? "" : sideName(scenario, entry.to);
  const how = entry.breach === undefined ? "" : t(`diplomacyScreen.breachHow.${camel(entry.breach)}`);
  const text =
    entry.kind === "kept" && entry.from === undefined
      ? t("diplomacyScreen.ledger.keptAll")
      : t(`diplomacyScreen.ledger.${camel(entry.kind)}`, { from, how, to });
  return {
    change: t("diplomacyScreen.ledger.change", { change: signed(entry.change) }),
    text,
    turn: t("diplomacyScreen.turn", { turn: entry.turn })
  };
}

/** The pact or treaty a breach was against, in a word: its type, or "a treaty". */
function agreementWord(state: GameState, breach: Breach): string {
  const pact = diplomacyOf(state).pacts?.find((candidate) => candidate.id === breach.ref);
  return pact === undefined ? t("diplomacyScreen.breachWhat.treaty") : pactTypeWord(pact.type).toLowerCase();
}

/** What a warning says a breach would break: "a pact: it attacked them". */
export const breachWhat = (state: GameState, breach: Breach): string =>
  t("diplomacyScreen.breachWhat", {
    how: t(`diplomacyScreen.breachHow.${camel(breach.kind)}`),
    type: agreementWord(state, breach)
  });

export const placeName = (scenario: Scenario, id: Parameters<typeof requireTerritory>[1]): string =>
  requireTerritory(scenario, id).name;

/** Why the host would not answer "what would they say?", in place. */
export function adviceRefusalWords(
  scenario: Scenario,
  refusal: DiplomacyRefusal | { readonly code: "not-your-seat" | "turn-ended" | "unavailable" }
): string {
  if (refusal.code === "not-your-seat") return t("diplomacyScreen.adviceNotSeat");
  if (refusal.code === "unavailable") return t("diplomacyScreen.adviceUnavailable");
  if (refusal.code === "turn-ended") return t("diplomacyScreen.ended");
  return diplomacyRefusalText(scenario, refusal as DiplomacyRefusal);
}
