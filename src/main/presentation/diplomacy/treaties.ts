import { requireFaction, requireTerritory } from "../../engine/lookup";
import type { Clause, DiplomacyRefusal, FactionId, Mark, Scenario, TreatyFailure } from "../../engine/types";
import { formatList, t } from "../../i18n";
import "../../i18n/en/diplomacy";
import "../../i18n/en/refusals";
import { amountText } from "../economy/amounts";
import { requireResource } from "../../engine/lookup";

/**
 * Treaties in words: the engine says clauses, marks and reasons as codes and ids; these are the
 * only places the sentences are written. No ids reach the screen: factions, places and resources
 * are named from the scenario.
 */

const side = (scenario: Scenario, id: FactionId): string => requireFaction(scenario, id).name;
const sides = (scenario: Scenario, ids: readonly FactionId[]): string =>
  formatList(ids.map((id) => side(scenario, id)));
const place = (scenario: Scenario, id: Parameters<typeof requireTerritory>[1]): string =>
  requireTerritory(scenario, id).name;

/**
 * An item's name, from the scenario's manifest when it has one that names the item, otherwise a
 * neutral word: an id never reaches the screen.
 */
export function itemName(scenario: Scenario, itemId: string): string {
  const items = (
    scenario as { readonly manifest?: { readonly items?: readonly { readonly id: string; readonly name: string }[] } }
  ).manifest?.items;
  return items?.find((item) => item.id === itemId)?.name ?? t("diplomacy.anItem");
}

/** One clause as a sentence; a secret clause says so. */
export function clauseText(scenario: Scenario, clause: Clause): string {
  const line = plainClauseText(scenario, clause);
  return clause.secret === true ? t("diplomacy.secret", { clause: line }) : line;
}

function plainClauseText(scenario: Scenario, clause: Clause): string {
  switch (clause.type) {
    case "transfer":
      return t("diplomacy.clauseTransfer", {
        amount: amountText(scenario, { [clause.resourceId]: clause.amount }),
        from: side(scenario, clause.from),
        to: side(scenario, clause.to)
      });
    case "hand-ground":
      return t("diplomacy.clauseHandGround", {
        from: side(scenario, clause.from),
        place: place(scenario, clause.territoryId),
        to: side(scenario, clause.to)
      });
    case "give-item":
      return t("diplomacy.clauseGiveItem", {
        from: side(scenario, clause.from),
        item: itemName(scenario, clause.itemId),
        to: side(scenario, clause.to)
      });
    case "passage":
      return t("diplomacy.clausePassage", {
        from: side(scenario, clause.from),
        to: side(scenario, clause.to)
      });
    case "trade-agreement":
      return t("diplomacy.clauseTrade", { a: side(scenario, clause.a), b: side(scenario, clause.b) });
    case "subsidy":
      return t("diplomacy.clauseSubsidy", {
        amount: amountText(scenario, { [clause.resourceId]: clause.amount }),
        from: side(scenario, clause.from),
        to: side(scenario, clause.to)
      });
    case "non-aggression":
      return t("diplomacy.clauseNonAggression", { members: sides(scenario, clause.members) });
    case "joint-attack":
      return t("diplomacy.clauseJointAttack", {
        attackers: sides(scenario, clause.attackers),
        territory: place(scenario, clause.territoryId),
        turn: clause.turn
      });
    case "act-for-me": {
      const key =
        clause.action.kind === "attack"
          ? "diplomacy.clauseActAttack"
          : clause.action.kind === "raid"
            ? "diplomacy.clauseActRaid"
            : "diplomacy.clauseActStayOut";
      return t(key, {
        actor: side(scenario, clause.actor),
        amount: amountText(scenario, { [clause.resourceId]: clause.amount }),
        payer: side(scenario, clause.payer),
        territory: place(scenario, clause.action.territoryId),
        turn: clause.turn
      });
    }
    case "leave-pact":
      return t("diplomacy.clauseLeavePact", { party: side(scenario, clause.party) });
    case "open-books":
      return t("diplomacy.clauseOpenBooks", {
        shown: side(scenario, clause.shown),
        viewer: side(scenario, clause.viewer)
      });
  }
}

/** One term of a treaty for the terms table: who gives, what, and to whom. */
export interface TermRow {
  readonly from: string;
  readonly gives: string;
  readonly to: string;
}

/** A clause as a table row (From, Gives, To); a pact's or a joint act's sides stand From, and "Each other" To. */
export function termRow(scenario: Scenario, clause: Clause): TermRow {
  const row = plainTerm(scenario, clause);
  return clause.secret === true ? { ...row, gives: t("diplomacy.termSecret", { gives: row.gives }) } : row;
}

function plainTerm(scenario: Scenario, clause: Clause): TermRow {
  const each = t("diplomacy.termEach");
  switch (clause.type) {
    case "transfer":
      return {
        from: side(scenario, clause.from),
        gives: amountText(scenario, { [clause.resourceId]: clause.amount }),
        to: side(scenario, clause.to)
      };
    case "subsidy":
      return {
        from: side(scenario, clause.from),
        gives: t("diplomacy.termSubsidy", { amount: amountText(scenario, { [clause.resourceId]: clause.amount }) }),
        to: side(scenario, clause.to)
      };
    case "hand-ground":
      return {
        from: side(scenario, clause.from),
        gives: place(scenario, clause.territoryId),
        to: side(scenario, clause.to)
      };
    case "give-item":
      return {
        from: side(scenario, clause.from),
        gives: itemName(scenario, clause.itemId),
        to: side(scenario, clause.to)
      };
    case "passage":
      return { from: side(scenario, clause.from), gives: t("diplomacy.termAccess"), to: side(scenario, clause.to) };
    case "trade-agreement":
      return { from: side(scenario, clause.a), gives: t("diplomacy.termTrade"), to: side(scenario, clause.b) };
    case "non-aggression":
      return {
        from: sides(scenario, clause.members),
        gives: t(
          clause.pactId !== undefined
            ? "diplomacy.termJoin"
            : clause.pact === "coalition"
              ? "diplomacy.termCoalition"
              : clause.pact === "defensive"
                ? "diplomacy.termDefence"
                : "diplomacy.termPeace"
        ),
        to: each
      };
    case "joint-attack":
      return {
        from: sides(scenario, clause.attackers),
        gives: t("diplomacy.termAttack", { territory: place(scenario, clause.territoryId), turn: clause.turn }),
        to: each
      };
    case "act-for-me":
      return {
        from: side(scenario, clause.payer),
        gives: t(
          clause.action.kind === "attack"
            ? "diplomacy.termServiceAttack"
            : clause.action.kind === "raid"
              ? "diplomacy.termServiceRaid"
              : "diplomacy.termServiceStayOut",
          {
            amount: amountText(scenario, { [clause.resourceId]: clause.amount }),
            territory: place(scenario, clause.action.territoryId),
            turn: clause.turn
          }
        ),
        to: side(scenario, clause.actor)
      };
    case "leave-pact":
      return { from: side(scenario, clause.party), gives: t("diplomacy.termLeave"), to: t("diplomacy.termPact") };
    case "open-books":
      return { from: side(scenario, clause.shown), gives: t("diplomacy.termBooks"), to: side(scenario, clause.viewer) };
  }
}

/** Several clauses, one sentence after another. */
export function clausesText(scenario: Scenario, clauses: readonly Clause[]): string {
  return clauses.map((clause) => clauseText(scenario, clause)).join(" ");
}

/** What a side did with a draft, as the results show it. */
export function markText(scenario: Scenario, factionId: FactionId, mark: Mark | "unmarked"): string {
  const key =
    mark === "signed"
      ? "diplomacy.markSigned"
      : mark === "refused"
        ? "diplomacy.markRefused"
        : mark === "abandoned"
          ? "diplomacy.markAbandoned"
          : "diplomacy.markUnmarked";
  return t("diplomacy.markLine", { mark: t(key), side: side(scenario, factionId) });
}

/** Why a draft did not become a treaty. */
export function failureText(scenario: Scenario, failure: TreatyFailure): string {
  switch (failure.code) {
    case "not-signed":
      return t("diplomacy.failNotSigned");
    case "too-many-treaties":
      return t("diplomacy.failTooMany", { side: side(scenario, failure.factionId) });
    case "payment-short":
      return t("diplomacy.failPaymentShort");
    case "gift-cap":
      return t("diplomacy.failGiftCap");
    case "no-longer-valid":
      return t("diplomacy.failChanged", { reason: diplomacyRefusalText(scenario, failure.refusal) });
  }
}

/** Why a draft or a mark is refused. */
export function diplomacyRefusalText(scenario: Scenario, refusal: DiplomacyRefusal): string {
  switch (refusal.code) {
    case "draft-changed":
      return t("diplomacy.refuseChanged");
    case "draft-too-large":
      return t("diplomacy.refuseTooLarge");
    case "ground-named-twice":
      return t("diplomacy.refuseGroundTwice");
    case "side-eliminated":
      return t("diplomacy.refuseEliminated");
    case "too-many-drafts-naming":
      return t("diplomacy.refuseNaming", { max: refusal.max });
    case "no-diplomacy":
      return t("diplomacy.refuseNoDiplomacy");
    case "clause-not-allowed":
      return t("diplomacy.refuseClauseNotAllowed");
    case "clause-party-unknown":
      return t("diplomacy.refuseClauseParty");
    case "clause-same-side":
      return t("diplomacy.refuseClauseSameSide");
    case "draft-locked":
      return t("diplomacy.refuseDraftLocked");
    case "draft-unknown":
      return t("diplomacy.refuseDraftUnknown");
    case "draft-without-clauses":
      return t("diplomacy.refuseNoClauses");
    case "duplicate-party":
      return t("diplomacy.refuseDuplicateParty");
    case "ground-not-held":
      return t("diplomacy.refuseGroundNotHeld");
    case "gift-cap":
      return t("diplomacy.refuseGiftCap", {
        max: refusal.max,
        resource: requireResource(scenario, refusal.resourceId).name,
        turns: scenario.diplomacy?.giftCap.turnsOfIncome ?? 1
      });
    case "item-already-held":
      return t("diplomacy.refuseItemAlreadyHeld");
    case "item-closed":
      return t("diplomacy.refuseItemClosed");
    case "item-not-for-receiver":
      return t("diplomacy.refuseItemNotForReceiver");
    case "item-not-held":
      return t("diplomacy.refuseItemNotHeld");
    case "item-not-tradeable":
      return t("diplomacy.refuseItemNotTradeable");
    case "mark-unknown":
      return t("diplomacy.refuseMarkUnknown");
    case "lifetime-out-of-range":
      return t("diplomacy.refuseLifetime", { max: refusal.max });
    case "not-author":
      return t("diplomacy.refuseNotAuthor");
    case "not-a-party":
      return t("diplomacy.refuseNotParty");
    case "pact-unknown":
      return t("diplomacy.refusePactUnknown");
    case "payment-not-affordable":
      return t("diplomacy.refusePayment");
    case "too-many-clauses":
      return t("diplomacy.refuseTooManyClauses", { max: refusal.max });
    case "too-many-drafts":
      return t("diplomacy.refuseTooManyDrafts", { max: refusal.max });
    case "too-many-parties":
      return t("diplomacy.refuseTooManyParties", { max: refusal.max });
    case "too-many-trade-agreements":
      return t("diplomacy.refuseTooManyTrade", { max: refusal.max });
    case "too-few-parties":
      return t("diplomacy.refuseTooFewParties");
    case "trade-not-linked":
      return t("diplomacy.refuseTradeNotLinked");
    case "turn-out-of-range":
      return t("diplomacy.refuseTurn");
    case "unknown-resource":
      return t("diplomacy.refuseUnknownResource");
    case "unknown-territory":
      return t("diplomacy.refuseUnknownTerritory");
    case "amount-out-of-range":
      return t("diplomacy.refuseAmount");
    case "party-committed":
      return t("diplomacy.refusePartyCommitted");
    case "duplicate-clause":
      return t("diplomacy.refuseDuplicateClause");
    case "too-many-ultimatums":
      return t("diplomacy.refuseTooManyUltimatums", { max: refusal.max });
    case "ultimatum-open":
      return t("diplomacy.refuseUltimatumOpen");
    case "agreement-unknown":
      return t("diplomacy.refuseAgreementUnknown");
    case "nothing-to-revoke":
      return t("diplomacy.refuseNothingToRevoke");
    case "no-consent-rule":
      return t("diplomacy.refuseNoConsentRule");
    case "case-needed":
      return t("refusals.caseNeeded", { faction: side(scenario, refusal.against) });
    case "pact-not-joinable":
      return t("diplomacy.refusePactNotJoinable");
    case "too-many-pacts":
      return t("diplomacy.refuseTooManyPacts", { max: refusal.max });
    case "ultimatum-author":
      return t("diplomacy.refuseUltimatumAuthor");
    case "ultimatum-too-many-orders":
      return t("diplomacy.refuseUltimatumTooMany", { max: refusal.max });
    case "ultimatum-order-invalid":
      return t("diplomacy.refuseUltimatumInvalid");
    case "ultimatum-order-kind":
      return t("diplomacy.refuseUltimatumKind");
    case "ultimatum-order-not-yours":
      return t("diplomacy.refuseUltimatumNotYours");
    case "ultimatum-unit-twice":
      return t("diplomacy.refuseUltimatumTwice");
    case "unit-already-ordered":
      return t("diplomacy.refuseUnitOrdered");
  }
}
