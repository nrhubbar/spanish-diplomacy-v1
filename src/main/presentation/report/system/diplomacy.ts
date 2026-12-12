import type { Breach, DiplomacyTurnOutcome, FactionId, PactType, Scenario } from "../../../engine/types";
import { formatList, t } from "../../../i18n";
import "../../../i18n/en/diplomacy";
import "../../../i18n/en/chat";
import { clausesText, failureText, itemName, markText } from "../../diplomacy/treaties";
import { amountText } from "../../economy/amounts";
import { factionLabel, type ReportLines, territoryLabel } from "./lines";

/**
 * Treaty outcomes as report sentences. What reaches a line is already the viewer's: a party reads
 * every clause, anyone else only the public ones, and refused treaties reach their parties alone.
 */

/** The line for each way a crisis ends. */
const crisisKeys = {
  access: "diplomacy.crisisAccess",
  settled: "diplomacy.crisisSettled",
  war: "diplomacy.crisisWar",
  withdrawn: "diplomacy.crisisWithdrawn"
} as const;

const names = (scenario: Scenario, ids: readonly FactionId[]): string =>
  formatList(ids.map((id) => factionLabel(scenario, id)));

const pactTypeKeys = {
  aggression: "diplomacy.pactTypeAggression",
  coalition: "diplomacy.pactTypeCoalition",
  defensive: "diplomacy.pactTypeDefensive",
  "non-aggression": "diplomacy.pactTypeNonAggression"
} as const satisfies Record<PactType, string>;

const breachKeys = {
  "action-undelivered": "diplomacy.brokeAction",
  attacked: "diplomacy.brokeAttacked",
  "defence-missed": "diplomacy.brokeDefence",
  "joint-attack-missed": "diplomacy.brokeJointAttack",
  "left-without-notice": "diplomacy.brokeLeft",
  "passage-abused": "diplomacy.brokePassageAbused",
  "passage-revoked": "diplomacy.brokePassageRevoked",
  "payment-missed": "diplomacy.brokePayment",
  raided: "diplomacy.brokeRaided",
  "stayed-in-pact": "diplomacy.brokeStayed"
} as const satisfies Record<Breach["kind"], string>;

export const diplomacyLines: ReportLines<DiplomacyTurnOutcome> = {
  "treaty-signed": (outcome, { scenario }) =>
    t("diplomacy.signed", {
      parties: names(scenario, outcome.parties),
      terms: clausesText(scenario, outcome.clauses),
      turn: outcome.endTurn
    }),
  "treaty-announced": (outcome, { scenario }) =>
    t("diplomacy.announced", {
      parties: names(scenario, outcome.parties),
      terms: clausesText(scenario, outcome.clauses),
      turn: outcome.endTurn
    }),
  "treaty-failed": (outcome, { scenario }) =>
    t("diplomacy.failed", {
      marks: formatList(outcome.parties.map((id) => markText(scenario, id, outcome.marks[id] ?? "unmarked"))),
      parties: names(scenario, outcome.parties),
      reason: failureText(scenario, outcome.reason)
    }),
  "treaty-payment": (outcome, { scenario }) => {
    const amount = amountText(scenario, { [outcome.resourceId]: outcome.amount });
    const to = factionLabel(scenario, outcome.to);
    if (outcome.cause === "trade-agreement" || outcome.from === undefined)
      return t("diplomacy.paymentTrade", { amount, to });
    const values = { amount, from: factionLabel(scenario, outcome.from), to };
    return t(
      outcome.cause === "subsidy"
        ? "diplomacy.paymentSubsidy"
        : outcome.cause === "act-for-me"
          ? "diplomacy.paymentAct"
          : "diplomacy.paymentTransfer",
      values
    );
  },
  "treaty-payment-missed": (outcome, { scenario }) =>
    t("diplomacy.missed", {
      amount: amountText(scenario, { [outcome.resourceId]: outcome.amount }),
      from: factionLabel(scenario, outcome.from),
      to: factionLabel(scenario, outcome.to)
    }),
  "treaty-item": (outcome, { scenario, viewer }) => {
    const values = {
      from: factionLabel(scenario, outcome.from),
      item: itemName(scenario, outcome.itemId),
      to: factionLabel(scenario, outcome.to)
    };
    return t(
      viewer === outcome.to ? "diplomacy.itemGot" : viewer === outcome.from ? "diplomacy.itemGave" : "diplomacy.item",
      values
    );
  },
  "treaty-action": (outcome, { scenario }) =>
    t(outcome.delivered ? "diplomacy.actionDone" : "diplomacy.actionNotDone", {
      actor: factionLabel(scenario, outcome.actor),
      payer: factionLabel(scenario, outcome.payer)
    }),
  "treaty-ended": (outcome, { scenario }) => t("diplomacy.ended", { parties: names(scenario, outcome.parties) }),
  "pact-formed": (outcome, { scenario }) => {
    const type = t(pactTypeKeys[outcome.pactType]);
    return outcome.joined === undefined
      ? t("diplomacy.pactFormed", { members: names(scenario, outcome.members), turn: outcome.endTurn, type })
      : t("diplomacy.pactJoined", {
          joined: names(scenario, outcome.joined),
          members: names(scenario, outcome.members),
          type
        });
  },
  "pact-left": (outcome, { scenario }) =>
    t(
      outcome.cause === "notice"
        ? "diplomacy.pactLeftNotice"
        : outcome.cause === "now"
          ? "diplomacy.pactLeftNow"
          : "diplomacy.pactLeftWar",
      {
        member: factionLabel(scenario, outcome.member),
        members: names(
          scenario,
          outcome.members.filter((id) => id !== outcome.member)
        )
      }
    ),
  "pact-ended": (outcome, { scenario }) =>
    t(
      outcome.cause === "expired"
        ? "diplomacy.pactEndedExpired"
        : outcome.cause === "dissolved"
          ? "diplomacy.pactEndedDissolved"
          : outcome.cause === "war"
            ? "diplomacy.pactEndedWar"
            : "diplomacy.pactEndedTreaty",
      { members: names(scenario, outcome.members) }
    ),
  "notice-given": (outcome, { scenario }) =>
    t("diplomacy.noticeGiven", {
      by: factionLabel(scenario, outcome.by),
      members: names(
        scenario,
        outcome.members.filter((id) => id !== outcome.by)
      ),
      turn: outcome.endsTurn
    }),
  "passage-revoked": (outcome, { scenario }) =>
    t("diplomacy.passageRevoked", { by: factionLabel(scenario, outcome.by), to: factionLabel(scenario, outcome.to) }),
  "promise-broken": ({ breach }, { scenario }) =>
    t(breachKeys[breach.kind], {
      against: names(scenario, breach.against),
      breaker: factionLabel(scenario, breach.breaker)
    }),
  "statement-broken": (outcome, { scenario, viewer }) => {
    // The sentence forms ("the Papal States"), not the formal names; a sentence that begins with one begins with a capital.
    const sentence = (id: FactionId): string => scenario.voices?.names[id] ?? factionLabel(scenario, id);
    const name = (id: FactionId): string => (id === viewer ? t("chat.you") : sentence(id));
    const side = outcome.side === undefined ? "" : name(outcome.side);
    const values = {
      side,
      speaker: sentence(outcome.speaker).replace(/^./u, (letter) => letter.toUpperCase()),
      to: outcome.channel === "table" ? t("chat.table") : name(outcome.to)
    };
    return t(
      outcome.intent === "attack"
        ? outcome.claim === "yes"
          ? "chat.brokeAttack"
          : "chat.brokeNoAttack"
        : outcome.intent === "join"
          ? "chat.brokeJoin"
          : "chat.brokeKeep",
      values
    );
  },
  "ultimatum-answered": (outcome, { scenario }) =>
    (outcome.unpaid?.length ?? 0) > 0
      ? t("diplomacy.ultimatumUnpaid", {
          author: factionLabel(scenario, outcome.author),
          unpaid: names(scenario, outcome.unpaid ?? [])
        })
      : outcome.refusedBy.length === 0
        ? t("diplomacy.ultimatumSigned", { author: factionLabel(scenario, outcome.author) })
        : t("diplomacy.ultimatumRefused", {
            author: factionLabel(scenario, outcome.author),
            refused: names(scenario, outcome.refusedBy)
          }),
  "ultimatum-orders": (outcome) =>
    t("diplomacy.ultimatumOrders", { dropped: outcome.ordersDropped, run: outcome.ordersRun }),
  "crisis-started": ({ crisis }, { scenario }) =>
    t("diplomacy.crisisStarted", {
      deadline: crisis.deadlineTurn,
      holder: factionLabel(scenario, crisis.holder),
      other: factionLabel(scenario, crisis.other),
      place: territoryLabel(scenario, crisis.territoryId)
    }),
  "crisis-ended": ({ crisis, how }, { scenario }) =>
    t(crisisKeys[how], {
      holder: factionLabel(scenario, crisis.holder),
      other: factionLabel(scenario, crisis.other),
      place: territoryLabel(scenario, crisis.territoryId)
    }),
  "war-case": (outcome, { scenario }) =>
    t(`diplomacy.warCase.${outcome.step}`, {
      against: factionLabel(scenario, outcome.against),
      by: factionLabel(scenario, outcome.by)
    }),
  "war-declared": (outcome, { scenario }) =>
    t("diplomacy.warDeclared", {
      a: factionLabel(scenario, outcome.between[0]),
      b: factionLabel(scenario, outcome.between[1])
    }),
  "war-ended": (outcome, { scenario }) =>
    t("diplomacy.warEnded", {
      a: factionLabel(scenario, outcome.between[0]),
      b: factionLabel(scenario, outcome.between[1])
    })
};
