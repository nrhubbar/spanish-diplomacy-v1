import type { Clause, DiplomacyState, FactionId, GameState, PactRecord, Treaty, TreatyDraft } from "../types";
import { isActive, publicSides } from "./state";

/**
 * What a seat may read of the diplomacy state (private by default; `viewFor` calls this and
 * nothing else leaves the record):
 * - a draft: only its parties, or everyone while the draft is public; a faction that is not a
 *   party never reads a secret clause, in a public draft too;
 * - a mark: only the viewer's own, until results reveal them in the report;
 * - a treaty in force: its parties read all of it; others read only its public clauses, and see
 *   no trace of a treaty with none;
 * - what is held back for a paid-on-delivery request, items, a pact's debts and the intents a side
 *   has queued: the parties' (and owner's) alone;
 * - an ultimatum: its author reads the attached orders; every other party reads only that it is
 *   an ultimatum and the ground it threatens, never whether orders are attached;
 * - a pact: its members read all of it; others read only a public pact, and only the members a
 *   public clause names (a secret pact leaves no trace), under its own opaque id;
 * - the trust ledger and the wars: public, except the entries about a secret clause, which only the
 *   sides named in them read.
 * With no viewer (a shared screen) only what is public is left.
 */

const publicOnly = (clauses: readonly Clause[]): readonly Clause[] =>
  clauses.filter((clause) => clause.secret !== true);

/** The sides an outsider is told of: those a public clause names, never one that appears only in secret clauses. */
function outsiders(
  clauses: readonly Clause[],
  parties: readonly FactionId[],
  author: FactionId
): { readonly author: FactionId; readonly parties: readonly FactionId[] } {
  const named = publicSides(clauses, parties);
  return { author: named.includes(author) ? author : (named[0] ?? author), parties: named };
}

/** An id carries its author's name, so an outsider who is not told the author is given a plain number in its place. */
const outsiderId = (id: string, author: FactionId, named: readonly FactionId[], place: number): string =>
  named.includes(author) ? id : `seen-${String(place)}`;

function draftView(draft: TreatyDraft, viewer: FactionId | undefined, place: number): TreatyDraft | undefined {
  const party = viewer !== undefined && draft.parties.includes(viewer);
  if (!party && draft.public !== true) return undefined;
  const own = party && draft.marks[viewer] !== undefined ? { [viewer]: draft.marks[viewer] } : {};
  const who = party
    ? { author: draft.author, parties: draft.parties }
    : outsiders(draft.clauses, draft.parties, draft.author);
  if (who.parties.length === 0) return undefined;
  const threat = draft.ultimatum?.threat === undefined ? {} : { threat: draft.ultimatum.threat };
  const ultimatum =
    draft.ultimatum === undefined
      ? {}
      : { ultimatum: { orders: viewer === draft.author ? [...draft.ultimatum.orders] : [], ...threat } };
  return {
    ...who,
    clauses: party ? draft.clauses : publicOnly(draft.clauses),
    id: party ? draft.id : outsiderId(draft.id, draft.author, who.parties, place),
    lifetime: draft.lifetime,
    marks: own,
    revision: draft.revision,
    ...ultimatum,
    ...(draft.public === true ? { public: true as const } : {})
  };
}

function pactView(pact: PactRecord, viewer: FactionId | undefined): PactRecord | undefined {
  const member = viewer !== undefined && pact.members.includes(viewer);
  if (!member && pact.secret === true) return undefined;
  return {
    endTurn: pact.endTurn,
    id: pact.id,
    members: [...pact.members],
    ...(pact.notices === undefined ? {} : { notices: pact.notices.map((notice) => ({ ...notice })) }),
    ...(member && pact.owed !== undefined ? { owed: pact.owed.map((debt) => ({ ...debt })) } : {}),
    ...(pact.secret === true ? { secret: true as const } : {}),
    signedTurn: pact.signedTurn,
    ...(pact.target === undefined ? {} : { target: { ...pact.target } }),
    // A treaty's id carries its author's name, which an outsider may not be told.
    treatyId: member ? pact.treatyId : pact.id,
    type: pact.type
  };
}

function treatyView(treaty: Treaty, viewer: FactionId | undefined, place: number): Treaty | undefined {
  const party = viewer !== undefined && treaty.parties.includes(viewer);
  const clauses = party ? treaty.clauses : publicOnly(treaty.clauses);
  if (clauses.length === 0) return undefined;
  const who = party
    ? { author: treaty.author, parties: treaty.parties }
    : outsiders(treaty.clauses, treaty.parties, treaty.author);
  return {
    ...who,
    clauses,
    endTurn: treaty.endTurn,
    ...(party && treaty.held !== undefined ? { held: treaty.held } : {}),
    id: party ? treaty.id : outsiderId(treaty.id, treaty.author, who.parties, place),
    // An outsider is told who gave notice only if a public clause names that side.
    ...(treaty.notice === undefined || !who.parties.includes(treaty.notice.by) ? {} : { notice: { ...treaty.notice } }),
    signedTurn: treaty.signedTurn
  };
}

export function diplomacyView(
  diplomacy: DiplomacyState | undefined,
  viewer: FactionId | undefined
): DiplomacyState | undefined {
  if (diplomacy === undefined) return undefined;
  const drafts = diplomacy.drafts.flatMap((draft, place) => draftView(draft, viewer, place) ?? []);
  const treaties = diplomacy.treaties.flatMap((treaty, place) => treatyView(treaty, viewer, place) ?? []);
  const pacts = (diplomacy.pacts ?? []).flatMap((pact) => pactView(pact, viewer) ?? []);
  const intents = (diplomacy.intents ?? [])
    .filter((intent) => viewer !== undefined && intent.by === viewer)
    .map((intent) => ({ ...intent }));
  const trust =
    diplomacy.trust === undefined
      ? undefined
      : {
          entries: diplomacy.trust.entries
            .filter(
              (entry) =>
                entry.secret !== true || (viewer !== undefined && (entry.from === viewer || entry.to === viewer))
            )
            .map((entry) => ({ ...entry })),
          values: { ...diplomacy.trust.values }
        };
  const wars = (diplomacy.wars ?? []).map(([a, b]) => [a, b] as const);
  // Cases for war are public; a request to begin or drop one is its sender's until the income step.
  const cases = (diplomacy.cases ?? []).map((entry) => ({ ...entry }));
  const caseRequests = (diplomacy.caseRequests ?? [])
    .filter((request) => viewer !== undefined && request.by === viewer)
    .map((request) => ({ ...request }));
  // Crises are public: every side sees who must settle what, where and by when.
  const crises = (diplomacy.crises ?? []).map((crisis) => ({ ...crisis }));
  const empty =
    drafts.length === 0 &&
    treaties.length === 0 &&
    pacts.length === 0 &&
    intents.length === 0 &&
    trust === undefined &&
    wars.length === 0 &&
    crises.length === 0 &&
    cases.length === 0 &&
    caseRequests.length === 0;
  if (empty) return undefined;
  return {
    ...(cases.length === 0 ? {} : { cases }),
    ...(caseRequests.length === 0 ? {} : { caseRequests }),
    ...(crises.length === 0 ? {} : { crises }),
    drafts,
    ...(intents.length === 0 ? {} : { intents }),
    next: {},
    ...(pacts.length === 0 ? {} : { pacts }),
    treaties,
    ...(trust === undefined ? {} : { trust }),
    ...(wars.length === 0 ? {} : { wars })
  };
}

/** The factions whose books the viewer may read, by a treaty in force: their treasury, queues and units in training. */
export function openBooksFor(
  state: Pick<GameState, "diplomacy" | "turnNumber">,
  viewer: FactionId | undefined
): readonly FactionId[] {
  if (viewer === undefined) return [];
  return (state.diplomacy?.treaties ?? [])
    .filter((treaty) => isActive(treaty, state.turnNumber))
    .flatMap((treaty) =>
      treaty.clauses.flatMap((clause) =>
        clause.type === "open-books" && clause.viewer === viewer ? [clause.shown] : []
      )
    );
}
