import { pairId } from "../../../engine/chat/state";
import type { FactionId, ItemId, Scenario, TurnOutcome } from "../../../engine/types";
import type { OutcomeKey } from "../../report/outcomeKeys";
import { outcomeText } from "../../report/outcomeText";
import { type MessageKey, t } from "../../../i18n";
import "../../../i18n/en/summary";
import type { EconomyIconName, SiteIconKind } from "../icons";

type OutcomeKind = TurnOutcome["kind"];

/** A group's icon: an outcome medallion (H's art), a route-coloured dot, or a small line icon. */
export type OutcomeGroupIcon =
  | { readonly medallion: OutcomeKey }
  | { readonly tone: "bounced" | "disbanded" | "moved" }
  | { readonly site: SiteIconKind }
  | { readonly economy: EconomyIconName };

export interface OutcomeGroupSpec {
  /** The kinds in the group, in the order its lines are listed. */
  readonly kinds: readonly OutcomeKind[];
  /** The group's heading, in the current language. */
  readonly label: string;
  readonly labelKey: MessageKey;
  /** Whether the group starts open: serious groups always, routine ones only when something went wrong. */
  readonly open: boolean | ((outcomes: readonly TurnOutcome[]) => boolean);
  readonly icon: OutcomeGroupIcon;
}

const any =
  (kinds: readonly OutcomeKind[]) =>
  (outcomes: readonly TurnOutcome[]): boolean =>
    outcomes.some((outcome) => kinds.includes(outcome.kind));

/**
 * The turn report's "What happened" groups, most serious first. Battles have their own
 * cards; the turn's conditions (weather, frostbite, time) and the treasury (income) have their
 * own sections. Every other outcome kind is in exactly one group.
 */
/** A group with its heading read from the catalog when shown. */
function withLabel(spec: Omit<OutcomeGroupSpec, "label">): OutcomeGroupSpec {
  return {
    ...spec,
    get label() {
      return t(spec.labelKey);
    }
  };
}

export const outcomeGroups: readonly OutcomeGroupSpec[] = (
  [
    {
      icon: { medallion: "surrendered" },
      kinds: ["disbanded-move"],
      labelKey: outcomeText.surrendered.titleKey,
      open: true
    },
    // Units cut off in contested ground with no path out through their own sub-territories, and ships lost with their port.
    {
      icon: { medallion: "surrendered" },
      kinds: ["path-surrender", "pocket-cut", "ships-lost"],
      labelKey: "summary.group.cutOff",
      open: true
    },
    { icon: { tone: "disbanded" }, kinds: ["invalid-order"], labelKey: "summary.group.disbanded", open: true },
    // Step 1: an order other than a move that failed at reveal (anything paid is refunded).
    { icon: { tone: "disbanded" }, kinds: ["rejected-order"], labelKey: "summary.group.notCarriedOut", open: true },
    { icon: { tone: "bounced" }, kinds: ["bounced-move"], labelKey: "summary.group.bounced", open: true },
    // Moves that stopped short: intercepted on the way, or held back by allowance or capacity.
    {
      icon: { tone: "bounced" },
      kinds: ["move-intercepted", "move-held-back", "ships-put-to-sea"],
      labelKey: "summary.group.stopped",
      open: true
    },
    { icon: { site: "withdraw" }, kinds: ["withdrew"], labelKey: "summary.group.withdrawals", open: true },
    // A territory where only one side had ground armies flipped whole.
    { icon: { tone: "moved" }, kinds: ["territory-flipped"], labelKey: "summary.group.takenWhole", open: true },
    { icon: { medallion: "recovered" }, kinds: ["recovered"], labelKey: outcomeText.recovered.titleKey, open: true },
    // Raids, recon, interceptions and support; generals' changes and rallies.
    {
      icon: { economy: "plane" },
      kinds: [
        "air-battle",
        "raid",
        "recon",
        "interception",
        "air-support",
        "grounded",
        "aircraft-rebased",
        "aircraft-lost"
      ],
      labelKey: "summary.group.air",
      open: true
    },
    {
      icon: { economy: "star" },
      kinds: ["general-died", "general-sacked", "replacement-due", "replacement-arrived", "rallied"],
      labelKey: "summary.group.generals",
      open: true
    },
    {
      icon: { medallion: "reinforcement-arrived" },
      kinds: ["reinforcement-arrived"],
      labelKey: outcomeText["reinforcement-arrived"].titleKey,
      open: false
    },
    { icon: { tone: "moved" }, kinds: ["successful-move"], labelKey: "summary.group.moved", open: false },
    { icon: { site: "rail" }, kinds: ["move-transit"], labelKey: "summary.group.longMoves", open: false },
    // Open when a unit was demoralized by it.
    {
      icon: { medallion: "demoralized" },
      kinds: ["fatigue"],
      labelKey: "summary.group.fatigue",
      open: (outcomes) => outcomes.some((outcome) => outcome.kind === "fatigue" && outcome.demoralized)
    },
    // Open when training paused, or a recruit or replenishment was refunded or cancelled.
    {
      icon: { economy: "flag" },
      kinds: [
        "training-completed",
        "training-started",
        "replenish-applied",
        "training-paused",
        "training-refunded",
        "replenish-cancelled",
        "unit-disbanded"
      ],
      labelKey: "summary.group.recruitment",
      open: any(["training-paused", "training-refunded", "replenish-cancelled"])
    },
    // Open when something was finished, lost or refunded.
    {
      icon: { economy: "chimney" },
      kinds: ["build-completed", "build-forfeited", "build-refunded", "build-progressed", "build-queued"],
      labelKey: "summary.group.building",
      open: any(["build-completed", "build-forfeited", "build-refunded"])
    },
    // Manifesting: open when an item was finished, lost, closed or could not start.
    {
      icon: { economy: "star" },
      kinds: [
        "manifest-completed",
        "manifest-tie",
        "manifest-lost",
        "manifest-closed",
        "manifest-refused",
        "manifest-waiting",
        "manifest-slot-lost",
        "manifest-granted",
        "manifest-trust",
        "manifest-owed",
        "manifest-aid",
        "manifest-rallied",
        "manifest-started",
        "manifest-progressed"
      ],
      labelKey: "summary.group.manifest",
      open: any([
        "manifest-completed",
        "manifest-tie",
        "manifest-lost",
        "manifest-closed",
        "manifest-refused",
        "manifest-waiting",
        "manifest-slot-lost"
      ])
    },
    { icon: { site: "rail" }, kinds: ["rail-damaged"], labelKey: "summary.group.railDamage", open: false },
    // Treaties signed or failed, what they paid, and what ended; open when one was made, failed or missed a payment.
    {
      icon: { economy: "coin" },
      kinds: [
        "treaty-signed",
        "treaty-announced",
        "treaty-failed",
        "treaty-payment",
        "treaty-payment-missed",
        "treaty-item",
        "treaty-action",
        "treaty-ended",
        "pact-formed",
        "pact-left",
        "pact-ended",
        "notice-given",
        "passage-revoked",
        "promise-broken",
        "statement-broken",
        "ultimatum-answered",
        "ultimatum-orders",
        "war-case",
        "war-declared",
        "war-ended",
        "crisis-started",
        "crisis-ended"
      ],
      labelKey: "summary.group.treaties",
      open: any([
        "treaty-signed",
        "treaty-announced",
        "treaty-failed",
        "treaty-payment-missed",
        "promise-broken",
        "statement-broken",
        "war-case",
        "war-declared",
        "ultimatum-answered",
        "crisis-started",
        "crisis-ended"
      ])
    }
  ] satisfies readonly Omit<OutcomeGroupSpec, "label">[]
).map(withLabel);

/** The kinds with sections of their own: battle cards (and the story of one with several sides), the turn's conditions, the treasury, and holds. */
export const sectionKinds: readonly OutcomeKind[] = [
  "battle",
  "battle-story",
  "no-move",
  "weather-rolled",
  "frostbite",
  "time-ran-out",
  "income",
  "upkeep"
];

/** A group's outcomes, in the order of its kinds (stable within a kind). */
export function groupMembers(group: OutcomeGroupSpec, outcomes: readonly TurnOutcome[]): readonly TurnOutcome[] {
  return group.kinds.flatMap((kind) => outcomes.filter((outcome) => outcome.kind === kind));
}

/** Whether a group with these outcomes starts open. */
export function groupOpen(group: OutcomeGroupSpec, outcomes: readonly TurnOutcome[]): boolean {
  return typeof group.open === "boolean" ? group.open : group.open(outcomes);
}

/** The Manifest item an outcome is about, if it is about one: a line of the report links to it. */
export function outcomeItem(outcome: TurnOutcome): ItemId | undefined {
  if (outcome.kind === "manifest-refused") return outcome.order.itemId;
  // A treaty hands an item over by a plain id of its own ledger: it is not a Manifest line.
  if (outcome.kind === "treaty-item") return undefined;
  return "itemId" in outcome ? outcome.itemId : undefined;
}

/** The sides a treaty line is about, in the order the line names them; empty for any other line. */
function treatySides(outcome: TurnOutcome): readonly FactionId[] {
  switch (outcome.kind) {
    case "treaty-signed":
    case "treaty-announced":
    case "treaty-failed":
    case "treaty-ended":
      return outcome.parties;
    case "pact-formed":
    case "pact-left":
    case "pact-ended":
      return outcome.members;
    case "notice-given":
      return [outcome.by, ...outcome.members];
    case "treaty-payment":
      return outcome.from === undefined ? [outcome.to] : [outcome.from, outcome.to];
    case "treaty-payment-missed":
    case "treaty-item":
      return [outcome.from, outcome.to];
    case "treaty-action":
      return [outcome.payer, outcome.actor];
    case "passage-revoked":
      return [outcome.by, outcome.to];
    case "promise-broken":
      return [outcome.breach.breaker, ...outcome.breach.against];
    case "ultimatum-answered":
      return [outcome.author, ...outcome.parties];
    case "war-case":
      return [outcome.by, outcome.against];
    case "war-declared":
    case "war-ended":
      return outcome.between;
    case "crisis-started":
    case "crisis-ended":
      return [outcome.crisis.holder, outcome.crisis.other];
    default:
      return [];
  }
}

/** The side a treaty line opens when tapped: the first it names that is not the reader's own. Undefined for a line about no one else. */
export function outcomeSide(outcome: TurnOutcome, viewer: FactionId | undefined): FactionId | undefined {
  return treatySides(outcome).find((id) => id !== viewer);
}

/**
 * Where a statement that did not hold opens when tapped: the table, the pair of the speaker and the
 * one it told, or the list of groups (the report holds no group's id). Undefined for any other line.
 */
export function outcomeTalk(scenario: Scenario, outcome: TurnOutcome): string | undefined {
  if (outcome.kind !== "statement-broken") return undefined;
  if (outcome.channel === "table") return "table";
  return outcome.channel === "pair"
    ? pairId(
        scenario.factions.map((faction) => faction.id),
        outcome.speaker,
        outcome.to
      )
    : "groups";
}
