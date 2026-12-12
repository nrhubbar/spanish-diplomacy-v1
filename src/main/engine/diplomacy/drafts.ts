import type {
  DiplomacyRefusal,
  DiplomacyState,
  DraftBody,
  FactionId,
  GameState,
  Mark,
  Scenario,
  TreatyDraft,
  UnitId
} from "../types";
import { marks } from "../types";
import { validateOrder } from "../validation";
import { checkClauses } from "./clauses";
import { diplomacyOf, withDiplomacy } from "./state";
import { hasCase } from "./consent";

/** A side with no unit and no ground left: it cannot be named in a treaty. */
function isEliminated(state: GameState, factionId: FactionId): boolean {
  const holds =
    Object.values(state.control).some((control) =>
      control.kind === "controlled" ? control.factionId === factionId : control.factionIds.includes(factionId)
    ) || Object.values(state.subTerritories).some((site) => site.holder === factionId);
  return !holds && !Object.values(state.units).some((unit) => unit.factionId === factionId);
}

/** The bytes a draft's terms take in the saved game. */
const sizeOf = (body: DraftBody): number => JSON.stringify(cleanBody(body)).length;

/** The limits that look across drafts: one author's bytes, and how many open drafts name one side. */
function checkRoom(
  scenario: Scenario,
  diplomacy: DiplomacyState,
  author: FactionId,
  body: DraftBody,
  replacing: string | undefined
): DiplomacyRefusal | undefined {
  const { limits } = scenario.diplomacy as NonNullable<Scenario["diplomacy"]>;
  const others = diplomacy.drafts.filter((draft) => draft.id !== replacing);
  const bytes =
    others.filter((draft) => draft.author === author).reduce((sum, draft) => sum + sizeOf(draft), 0) + sizeOf(body);
  if (bytes > limits.maxDraftBytes) return { code: "draft-too-large" };
  // Not private: this refusal shows that the named side is in that many open drafts. That is accepted, as a way to stop one side being buried.
  const crowded = body.parties.some(
    (id) => others.filter((draft) => draft.parties.includes(id)).length >= limits.maxDraftsNamingSide
  );
  if (crowded) return { code: "too-many-drafts-naming", max: limits.maxDraftsNamingSide };
  if (body.ultimatum === undefined) return undefined;
  // Ultimatums are the loud way to open a war: a few at once, and one to each target.
  const open = others.filter((draft) => draft.author === author && draft.ultimatum !== undefined);
  if (open.length >= limits.maxUltimatums) return { code: "too-many-ultimatums", max: limits.maxUltimatums };
  const targets = body.parties.filter((id) => id !== author);
  return open.some((draft) => draft.parties.some((id) => id !== author && targets.includes(id)))
    ? { code: "ultimatum-open" }
    : undefined;
}

/**
 * Drafts during planning: creating, amending, marking and abandoning. Each function
 * takes the board being planned on and returns the next board, or why not. The sender is always
 * a faction the host has already matched to the player; here it is judged against the draft.
 */

export type DraftResult =
  | { readonly draftId: string; readonly ok: true; readonly state: GameState }
  | { readonly ok: false; readonly refusal: DiplomacyRefusal };

const refuse = (refusal: DiplomacyRefusal): DraftResult => ({ ok: false, refusal });

/** The shape and size of a body, and every clause against the board, for a sender. */
export function checkDraftBody(
  scenario: Scenario,
  state: GameState,
  sender: FactionId,
  body: DraftBody,
  ordered: ReadonlySet<UnitId> = noUnits,
  committed: ReadonlySet<FactionId> = noSides
): DiplomacyRefusal | undefined {
  const rules = scenario.diplomacy;
  if (rules === undefined) return { code: "no-diplomacy" };
  const { limits } = rules;
  const { clauses, lifetime, parties } = body;
  if (parties.length < 2) return { code: "too-few-parties" };
  if (parties.length > limits.maxParties) return { code: "too-many-parties", max: limits.maxParties };
  if (new Set(parties).size !== parties.length) return { code: "duplicate-party" };
  if (!parties.every((id) => scenario.factions.some((faction) => faction.id === id)))
    return { code: "clause-party-unknown" };
  if (parties.some((id) => isEliminated(state, id))) return { code: "side-eliminated" };
  // A side that has ended its turn cannot be asked again: no draft, and no ultimatum, may name it.
  if (parties.some((id) => id !== sender && committed.has(id))) return { code: "party-committed" };
  if (!parties.includes(sender)) return { code: "not-a-party" };
  if (clauses.length === 0) return { code: "draft-without-clauses" };
  if (clauses.length > limits.maxClauses) return { code: "too-many-clauses", max: limits.maxClauses };
  if (!Number.isInteger(lifetime) || lifetime < 1 || lifetime > limits.maxLifetime)
    return { code: "lifetime-out-of-range", max: limits.maxLifetime };
  const refusal = checkClauses({ lifetime, parties, rules, scenario, state, viewer: sender }, clauses);
  return refusal ?? checkUltimatum(scenario, state, sender, body, ordered);
}

const noUnits: ReadonlySet<UnitId> = new Set();
const noSides: ReadonlySet<FactionId> = new Set();

/**
 * The orders an ultimatum carries are the sender's own and must be orders the sender could give
 * now: moves and air missions, each for a unit that is the sender's, validated like any order, no
 * unit twice, and none for a unit the sender has already ordered this turn (`ordered`), so the
 * ultimatum can never spend more than the sender could order anyway.
 */
function checkUltimatum(
  scenario: Scenario,
  state: GameState,
  sender: FactionId,
  body: DraftBody,
  ordered: ReadonlySet<UnitId>
): DiplomacyRefusal | undefined {
  const { ultimatum } = body;
  if (ultimatum === undefined) return undefined;
  const max = scenario.diplomacy?.limits.maxAttachedOrders ?? 0;
  if (ultimatum.threat !== undefined && !scenario.index.territories.has(ultimatum.threat))
    return { code: "unknown-territory" };
  if (ultimatum.orders.length > max) return { code: "ultimatum-too-many-orders", max };
  // The consent rule: refusing an ultimatum is war, so the sender must have a case against every target.
  const against = body.parties.find((party) => party !== sender && !hasCase(scenario, state, sender, party));
  if (against !== undefined) return { against, code: "case-needed" };
  const used = new Set<UnitId>();
  for (const order of ultimatum.orders) {
    if (order.kind !== "move" && order.kind !== "air-mission") return { code: "ultimatum-order-kind" };
    if (order.factionId !== sender) return { code: "ultimatum-order-not-yours" };
    if (used.has(order.unitId)) return { code: "ultimatum-unit-twice" };
    if (ordered.has(order.unitId)) return { code: "unit-already-ordered" };
    used.add(order.unitId);
    if (!validateOrder(scenario, state, order).ok) return { code: "ultimatum-order-invalid" };
  }
  return undefined;
}

/** A body as it is kept: only its own fields, in a fixed order. */
function cleanBody(body: DraftBody): DraftBody {
  return {
    clauses: body.clauses,
    lifetime: body.lifetime,
    parties: body.parties,
    ...(body.ultimatum === undefined
      ? {}
      : {
          ultimatum: {
            orders: body.ultimatum.orders,
            ...(body.ultimatum.threat === undefined ? {} : { threat: body.ultimatum.threat })
          }
        }),
    ...(body.public === true ? { public: true as const } : {})
  };
}

/** The terms as the parties other than the author read them: the attached orders left out. */
const readable = (body: DraftBody): unknown => ({
  ...body,
  ultimatum: body.ultimatum === undefined ? undefined : { threat: body.ultimatum.threat }
});

/** A faction drafts a treaty: it becomes the author, and one of the parties. */
export function createDraft(
  scenario: Scenario,
  state: GameState,
  sender: FactionId,
  body: DraftBody,
  ordered: ReadonlySet<UnitId> = noUnits,
  committed: ReadonlySet<FactionId> = noSides
): DraftResult {
  const refusal = checkDraftBody(scenario, state, sender, body, ordered, committed);
  if (refusal !== undefined) return refuse(refusal);
  const diplomacy = diplomacyOf(state);
  const max = scenario.diplomacy?.limits.maxOpenDrafts ?? 0;
  if (diplomacy.drafts.filter((draft) => draft.author === sender).length >= max)
    return refuse({ code: "too-many-drafts", max });
  const room = checkRoom(scenario, diplomacy, sender, body, undefined);
  if (room !== undefined) return refuse(room);
  // Each author counts its own drafts, so an id says nothing about anyone else's.
  const number = diplomacy.next[sender] ?? 1;
  const draft: TreatyDraft = {
    ...cleanBody(body),
    author: sender,
    id: `${sender}-${String(number)}`,
    marks: authorMarks(body, sender),
    revision: 1
  };
  return {
    draftId: draft.id,
    ok: true,
    state: withDiplomacy(state, {
      ...diplomacy,
      drafts: [...diplomacy.drafts, draft],
      next: { ...diplomacy.next, [sender]: number + 1 }
    })
  };
}

/** Sending an ultimatum is signing it: the author's mark is Signed from the start, and only the targets answer. */
const authorMarks = (body: DraftBody, author: FactionId): TreatyDraft["marks"] =>
  body.ultimatum === undefined ? {} : { [author]: "signed" };

function find(diplomacy: DiplomacyState, draftId: string): TreatyDraft | undefined {
  return diplomacy.drafts.find((draft) => draft.id === draftId);
}

/** A faction that is not a party does not learn the draft exists. */
function partyDraft(diplomacy: DiplomacyState, draftId: string, sender: FactionId): TreatyDraft | undefined {
  const draft = find(diplomacy, draftId);
  return draft?.parties.includes(sender) === true ? draft : undefined;
}

function replace(state: GameState, draft: TreatyDraft): GameState {
  const diplomacy = diplomacyOf(state);
  return withDiplomacy(state, {
    ...diplomacy,
    drafts: diplomacy.drafts.map((candidate) => (candidate.id === draft.id ? draft : candidate))
  });
}

/**
 * Any party edits a draft: the body is replaced whole and every mark is cleared, so nobody has
 * signed terms they did not see. A party that has already ended its turn cannot be asked again,
 * so the draft is locked once another party has committed (`committed`). The author stays a party.
 */
export function amendDraft(
  scenario: Scenario,
  state: GameState,
  sender: FactionId,
  draftId: string,
  body: DraftBody,
  committed: ReadonlySet<FactionId>,
  revision: number,
  ordered: ReadonlySet<UnitId> = noUnits
): DraftResult {
  const draft = partyDraft(diplomacyOf(state), draftId, sender);
  if (draft === undefined) return refuse({ code: "draft-unknown" });
  if (revision !== draft.revision) return refuse({ code: "draft-changed" });
  if (draft.parties.some((id) => id !== sender && committed.has(id))) return refuse({ code: "draft-locked" });
  if ((draft.ultimatum !== undefined || body.ultimatum !== undefined) && draft.author !== sender)
    return refuse({ code: "ultimatum-author" });
  const refusal = checkDraftBody(scenario, state, sender, body, ordered, committed);
  if (refusal !== undefined) return refuse(refusal);
  if (!body.parties.includes(draft.author)) return refuse({ code: "not-author" });
  const room = checkRoom(scenario, diplomacyOf(state), draft.author, body, draft.id);
  if (room !== undefined) return refuse(room);
  const next = cleanBody(body);
  // Only what the other parties can read decides whether the terms changed: a change to the hidden
  // attached orders alone keeps the revision and every mark, so no target learns orders exist.
  const same = JSON.stringify(readable(next)) === JSON.stringify(readable(cleanBody(draft)));
  if (same)
    return {
      draftId,
      ok: true,
      state:
        JSON.stringify(next) === JSON.stringify(cleanBody(draft))
          ? state
          : replace(state, { ...draft, ...(next.ultimatum === undefined ? {} : { ultimatum: next.ultimatum }) })
    };
  return {
    draftId,
    ok: true,
    state: replace(state, {
      ...next,
      author: draft.author,
      id: draft.id,
      marks: authorMarks(body, draft.author),
      revision: draft.revision + 1
    })
  };
}

/** A party marks a draft Signed, Refused or Abandoned. When every party has marked it Abandoned it is gone at once. */
export function markDraft(
  state: GameState,
  sender: FactionId,
  draftId: string,
  mark: Mark,
  revision: number
): DraftResult {
  if (!(marks as readonly string[]).includes(mark)) return refuse({ code: "mark-unknown" });
  const diplomacy = diplomacyOf(state);
  const draft = partyDraft(diplomacy, draftId, sender);
  if (draft === undefined) return refuse({ code: "draft-unknown" });
  // A mark is for the terms its player read: a draft amended since is not the one they saw.
  if (revision !== draft.revision) return refuse({ code: "draft-changed" });
  if (draft.ultimatum !== undefined && draft.author === sender) return refuse({ code: "ultimatum-author" });
  const marked: TreatyDraft = { ...draft, marks: { ...draft.marks, [sender]: mark } };
  const allAbandoned = marked.parties.every((id) => marked.marks[id] === "abandoned");
  if (!allAbandoned) return { draftId, ok: true, state: replace(state, marked) };
  return {
    draftId,
    ok: true,
    state: withDiplomacy(state, {
      ...diplomacy,
      drafts: diplomacy.drafts.filter((candidate) => candidate.id !== draftId)
    })
  };
}

/** The author takes the draft back: it is gone at once, for everyone. */
export function abandonDraft(state: GameState, sender: FactionId, draftId: string): DraftResult {
  const diplomacy = diplomacyOf(state);
  const draft = partyDraft(diplomacy, draftId, sender);
  if (draft === undefined) return refuse({ code: "draft-unknown" });
  if (draft.author !== sender) return refuse({ code: "not-author" });
  return {
    draftId,
    ok: true,
    state: withDiplomacy(state, {
      ...diplomacy,
      drafts: diplomacy.drafts.filter((candidate) => candidate.id !== draftId)
    })
  };
}
