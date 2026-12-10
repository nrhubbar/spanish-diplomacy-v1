import { amendDraft, createDraft } from "../../../engine/diplomacy/drafts";
import { wouldBreachIntent } from "../../../engine/diplomacy/breach";
import { diplomacyOf } from "../../../engine/diplomacy/state";
import { atWar, stance, trustOf } from "../../../engine/diplomacy/trust";
import type {
  Breach,
  DiplomacyRules,
  DiplomacyRefusal,
  DraftBody,
  FactionDefinition,
  FactionId,
  GameState,
  LedgerEntry,
  PactRecord,
  Scenario,
  Treaty,
  TreatyDraft,
  UnitId
} from "../../../engine/types";

/**
 * What the Diplomacy tab reads, worked out from the game as the viewer sees it: how each other
 * side stands, how far it trusts you, and the agreements you share. Public facts only, plus the
 * viewer's own drafts and pacts, which the view already holds.
 */

/** How a side stands toward you: allied, at war, rivals, then the long tail of neutral sides. */
export const stances = ["allied", "war", "rival", "neutral"] as const;
export type Stance = (typeof stances)[number];

export interface SideRow {
  readonly faction: FactionDefinition;
  /** Pacts you share (public ones, and any secret one you are in). */
  readonly pacts: number;
  readonly stance: Stance;
  /** How far this side trusts you, 0 to 100. */
  readonly trust: number;
  /** The treaties in force with it. */
  readonly treaties: number;
}

/** Whether the scenario has treaties at all. */
export const hasDiplomacy = (scenario: Scenario): boolean => scenario.diplomacy !== undefined;

/** The scenario's treaty rules. The tab is only drawn for a scenario that has them. */
export function rulesOf(scenario: Scenario): DiplomacyRules {
  if (scenario.diplomacy === undefined) throw new Error("This scenario has no treaties.");
  return scenario.diplomacy;
}

/** Turns of a treaty still to run, counting this one. */
export const turnsLeft = (treaty: Pick<Treaty, "endTurn">, state: Pick<GameState, "turnNumber">): number =>
  Math.max(0, treaty.endTurn - state.turnNumber + 1);

/** The pacts two sides are both in. */
export function sharedPacts(state: GameState, a: FactionId, b: FactionId): readonly PactRecord[] {
  return (diplomacyOf(state).pacts ?? []).filter((pact) => pact.members.includes(a) && pact.members.includes(b));
}

/** The treaties in force that a side and you are both party to. */
export function sharedTreaties(state: GameState, a: FactionId, b: FactionId): readonly Treaty[] {
  return diplomacyOf(state).treaties.filter(
    (treaty) => treaty.endTurn >= state.turnNumber && treaty.parties.includes(a) && treaty.parties.includes(b)
  );
}

export function stanceOf(scenario: Scenario, state: GameState, from: FactionId, toward: FactionId): Stance {
  const rules = rulesOf(scenario);
  const diplomacy = diplomacyOf(state);
  if (atWar(diplomacy, from, toward)) return "war";
  const value = stance(rules.trust, diplomacy, from, toward);
  return value > 0 ? "allied" : value < 0 ? "rival" : "neutral";
}

/** The other sides, allied first and neutral last, each group in the scenario's order. */
export function sideRows(scenario: Scenario, state: GameState, viewer: FactionId): readonly SideRow[] {
  const rules = rulesOf(scenario);
  const diplomacy = diplomacyOf(state);
  const rows = scenario.factions
    .filter((faction) => faction.id !== viewer)
    .map((faction): SideRow => ({
      faction,
      pacts: sharedPacts(state, viewer, faction.id).length,
      stance: stanceOf(scenario, state, viewer, faction.id),
      trust: Math.round(trustOf(rules.trust, diplomacy, faction.id, viewer)),
      treaties: sharedTreaties(state, viewer, faction.id).length
    }));
  return [...rows].sort((a, b) => stances.indexOf(a.stance) - stances.indexOf(b.stance));
}

/** The named lines of the public ledger that are about a side and you, newest first. */
export function historyWith(state: GameState, viewer: FactionId, other: FactionId): readonly LedgerEntry[] {
  const entries = diplomacyOf(state).trust?.entries ?? [];
  return entries
    .filter(
      (entry) =>
        (entry.from === other || entry.to === other || entry.from === undefined) &&
        (entry.from === viewer || entry.to === viewer || entry.from === other || entry.to === other)
    )
    .toReversed();
}

/** Drafts the viewer is party to, newest first. */
export const draftsFor = (state: GameState, viewer: FactionId): readonly TreatyDraft[] =>
  diplomacyOf(state)
    .drafts.filter((draft) => draft.parties.includes(viewer))
    .toReversed();

/** What a player's mark on a draft reads as: an unmarked draft counts as refused. */
export type MarkState = "signed" | "refused" | "abandoned" | "unmarked";
export const markOf = (draft: TreatyDraft, viewer: FactionId): MarkState => draft.marks[viewer] ?? "unmarked";

/** Pacts you are in, and treaties you are party to, that a notice can end: those still running and with no notice from you yet. */
export function endable(
  state: GameState,
  viewer: FactionId,
  other?: FactionId
): { readonly pacts: readonly PactRecord[]; readonly treaties: readonly Treaty[] } {
  const diplomacy = diplomacyOf(state);
  const queued = new Set((diplomacy.intents ?? []).filter((intent) => intent.by === viewer).map((intent) => intent.id));
  const inPact = new Set((diplomacy.pacts ?? []).map((pact) => pact.treatyId));
  const pacts = (diplomacy.pacts ?? []).filter(
    (pact) =>
      pact.members.includes(viewer) &&
      (other === undefined || pact.members.includes(other)) &&
      pact.type !== "aggression" &&
      !queued.has(pact.id) &&
      pact.notices?.some((notice) => notice.by === viewer) !== true
  );
  const treaties = diplomacy.treaties.filter(
    (treaty) =>
      treaty.parties.includes(viewer) &&
      (other === undefined || treaty.parties.includes(other)) &&
      treaty.endTurn >= state.turnNumber &&
      !queued.has(treaty.id) &&
      !inPact.has(treaty.id) &&
      treaty.notice === undefined &&
      treaty.clauses.some((clause) => ongoing.has(clause.type))
  );
  return { pacts, treaties };
}

/** Clauses that keep running after the reveal, so there is something to give notice of. */
const ongoing: ReadonlySet<string> = new Set(["trade-agreement", "subsidy", "non-aggression", "passage", "open-books"]);

/** The agreements you have queued a notice or an exit for, so a card can say so and offer to take it back. */
export const queuedFor = (
  state: GameState,
  viewer: FactionId
): readonly { readonly id: string; readonly how: "notice" | "now" }[] =>
  (diplomacyOf(state).intents ?? [])
    .filter((intent) => intent.by === viewer)
    .map((intent) => ({ how: intent.how, id: intent.id }));

/** How far one side trusts another, 0 to 100. */
export function trustIn(scenario: Scenario, state: GameState, truster: FactionId, trusted: FactionId): number {
  return Math.round(trustOf(rulesOf(scenario).trust, diplomacyOf(state), truster, trusted));
}

/** What leaving an agreement at once would break. */
export const breachesOfLeaving = (state: GameState, viewer: FactionId, agreementId: string): readonly Breach[] =>
  wouldBreachIntent(state, viewer, { how: "now", id: agreementId });

/** What the engine says of a treaty as written: its refusal, or nothing when it would be taken. A new draft or a changed one. */
export function draftRefusal(
  scenario: Scenario,
  state: GameState,
  sender: FactionId,
  body: DraftBody,
  ordered: ReadonlySet<UnitId>,
  committed: ReadonlySet<FactionId>,
  amend?: { readonly id: string; readonly revision: number }
): DiplomacyRefusal | undefined {
  const result =
    amend === undefined
      ? createDraft(scenario, state, sender, body, ordered, committed)
      : amendDraft(scenario, state, sender, amend.id, body, committed, amend.revision, ordered);
  return result.ok ? undefined : result.refusal;
}
