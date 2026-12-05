import type { FactionId, TreatyDraft } from "../../main/engine/types";
import { parseCommand } from "../../main/game/commandSchema";
import { applyCommand } from "../../main/game/service";
import type { DiplomacyActs, GameRecord, GameRefusal, PlayerId } from "../../main/game/types";
import type { ChangeKind } from "../socket/types";
import { afterDeadline, malformed, mutate, notPlaying, ok, refuse, unusedEntropy, type Decision } from "./actions";
import { parseBody } from "./schemas";
import type { Caller, Deps, Reply } from "./types";
import { diplomacyShape } from "./view";

/**
 * The treaty actions: a draft is created, amended, marked or abandoned, and an agreement is ended,
 * through the same game service a local game uses, saved with the version it loaded (redone from a
 * fresh load on a lost race). They are not orders: they change the board being planned on at once,
 * for the parties, and a seat that has ended its turn cannot make them.
 *
 * What the caller may know (decided here, tested in `treaties.test.ts`):
 * - Replies and refusals carry only that seat's own view (`diplomacyShape`, the engine's allow-list)
 *   and the engine's refusal code. A draft the seat is not party to is "draft-unknown", exactly as a draft
 *   that does not exist, so a seat cannot probe for secret drafts by id.
 * - Pushes go to the players whose own view changed and to no one else (`pushOf`): a mark reaches its marker alone, a change to
 *   an ultimatum's hidden orders reaches its author alone, a secret draft reaches its parties. A seat that is not told
 *   learns nothing from push timing or counts; the game version also rises with every other seat's order save, which
 *   pushes nothing, so a treaty command looks no different there.
 */

/** Treaty commands one seat may have accepted in one turn: so one player cannot bloat the game's writes. */
export const maxTreatyCommands = 60;

type TreatyAction = "AbandonDraft" | "AmendDraft" | "CreateDraft" | "EndAgreement" | "MarkDraft";

/** The code a refusal answers with: `bad-treaty` carries the engine's reason; two reasons are also codes of their own. */
function refusal(why: GameRefusal): Reply {
  if (why.code !== "bad-treaty") return refuse(why.code);
  const code = why.refusal.code === "draft-changed" || why.refusal.code === "party-committed" ? why.refusal.code : "bad-treaty";
  return refuse(code, why.refusal);
}

const actsOf = (record: GameRecord): DiplomacyActs => (record.diplomacyActs?.turn === record.state.turnNumber ? record.diplomacyActs : { by: {}, turn: record.state.turnNumber });

/** The same JSON whatever order its keys came in. */
const canonical = (value: unknown): string => JSON.stringify(value, (_key, item: unknown) => (typeof item === "object" && item !== null && !Array.isArray(item) ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => a.localeCompare(b))) : item));
const termsOf = (draft: { readonly clauses: unknown; readonly lifetime: number; readonly parties: unknown; readonly public?: true; readonly ultimatum?: unknown }): string =>
  canonical({ clauses: draft.clauses, lifetime: draft.lifetime, parties: draft.parties, public: draft.public, ultimatum: draft.ultimatum });

const draftsOf = (record: GameRecord): readonly TreatyDraft[] => record.state.diplomacy?.drafts ?? [];

/** The players who hold these seats, once each. */
export function holders(record: GameRecord, factions: readonly FactionId[]): readonly PlayerId[] {
  const players = factions.flatMap((id) => { const seat = Object.hasOwn(record.seats, id) ? record.seats[id] : undefined; return seat?.kind === "human" ? [seat.playerId] : []; });
  return [...new Set(players)];
}

/**
 * Who is told: exactly the seats whose own view of the diplomacy changed (the view they would be sent, compared before and after),
 * so a change a seat cannot read (a mark of another party, the hidden orders of an ultimatum, a secret clause in a draft it is not
 * party to) tells it nothing, and a field added to the view later is covered without a special case here. Each player once.
 */
function pushOf(before: GameRecord, after: GameRecord): { readonly kind: ChangeKind; readonly to: readonly PlayerId[] } {
  const seen = (record: GameRecord, id: FactionId): string => JSON.stringify(diplomacyShape(record, id) ?? null);
  const changed = (Object.keys(after.seats) as FactionId[]).filter((id) => seen(before, id) !== seen(after, id));
  return { kind: "treaty", to: holders(after, changed) };
}

export async function treatyAction(action: TreatyAction, deps: Deps, caller: Caller, input: unknown): Promise<Reply> {
  const body = parseBody(action, input);
  if (body === undefined) return malformed();
  const factionId = body.factionId as FactionId;
  const request = action === "CreateDraft" ? (body as { readonly requestId?: string }).requestId : undefined;
  const command = ((): unknown => {
    const seat = { factionId: body.factionId, turnNumber: body.turnNumber };
    switch (action) {
      case "CreateDraft": return { ...seat, body: (body as { body: unknown }).body, kind: "draft-treaty" };
      case "AmendDraft": { const amend = body as { body: unknown; draftId: string; revision: number }; return { ...seat, body: amend.body, draftId: amend.draftId, kind: "draft-treaty", revision: amend.revision }; }
      case "MarkDraft": { const mark = body as { draftId: string; mark: string; revision: number }; return { ...seat, draftId: mark.draftId, kind: "mark-treaty", mark: mark.mark, revision: mark.revision }; }
      case "AbandonDraft": return { ...seat, draftId: (body as { draftId: string }).draftId, kind: "abandon-treaty" };
      case "EndAgreement": { const end = body as { agreementId: string; how: string; undo?: true }; return { ...seat, agreementId: end.agreementId, how: end.how, kind: "end-agreement", ...(end.undo === true ? { undo: true } : {}) }; }
    }
  })();
  /** The answer to a seat: its view of the diplomacy, and the draft the action made or named. */
  const answer = (draftId?: string) => (record: GameRecord): Reply => {
    // Always present: nothing to show is an empty view, not a missing one.
    const diplomacy = diplomacyShape(record, factionId) ?? { drafts: [], treaties: [] };
    return ok({ diplomacy, ...(draftId === undefined ? {} : { draftId }), version: record.version });
  };
  return mutate(deps, caller, body, async (found): Promise<Decision> => {
    const { record } = found;
    const stopped = notPlaying(record);
    if (stopped !== undefined) return stopped;
    const late = await afterDeadline(deps, record);
    if (late !== undefined) return late;
    const parsed = parseCommand(command);
    if (!parsed.ok) return malformed();
    const holds = found.seats.includes(factionId);
    const acts = actsOf(record);
    // A repeat of a CreateDraft that landed (same request id, same seat, same turn) is the same draft, not another.
    const prior = acts.requests?.[factionId];
    if (holds && request !== undefined && prior?.id === request) return answer(prior.draftId)(record);
    // A repeat of an amendment that landed: the draft already holds exactly these terms.
    // Only for the author: the terms include the attached orders of an ultimatum, which no other party may be able to test a guess against.
    if (holds && parsed.command.kind === "draft-treaty" && parsed.command.draftId !== undefined) {
      const draft = draftsOf(record).find((candidate) => candidate.id === (parsed.command as { draftId: string }).draftId && candidate.author === factionId);
      if (draft !== undefined && termsOf(draft) === termsOf(parsed.command.body)) return answer(draft.id)(record);
    }
    const result = applyCommand(found.scenario, record, found.caller, parsed.command, deps.now(), unusedEntropy);
    if (!result.ok) return refusal(result.refusal);
    const made = draftsOf(result.record).find((draft) => !draftsOf(record).some((old) => old.id === draft.id));
    const draftId = made?.id ?? (parsed.command.kind === "draft-treaty" || parsed.command.kind === "mark-treaty" || parsed.command.kind === "abandon-treaty" ? parsed.command.draftId : undefined);
    // A repeat of something already done changes nothing: a mark given again, an agreement ended the same way again.
    if (canonical(result.record.state.diplomacy) === canonical(record.state.diplomacy)) return answer(draftId)(record);
    if ((acts.by[factionId] ?? 0) >= maxTreatyCommands) return refuse("draft-limit");
    const requests = request !== undefined && made !== undefined ? { ...acts.requests, [factionId]: { draftId: made.id, id: request } } : acts.requests;
    const next: GameRecord = { ...result.record, diplomacyActs: { by: { ...acts.by, [factionId]: (acts.by[factionId] ?? 0) + 1 }, ...(requests === undefined ? {} : { requests }), turn: record.state.turnNumber } };
    return { push: pushOf(record, next), record: next, reply: answer(draftId) };
  });
}

export const createDraft = (deps: Deps, caller: Caller, input: unknown): Promise<Reply> => treatyAction("CreateDraft", deps, caller, input);
export const amendDraft = (deps: Deps, caller: Caller, input: unknown): Promise<Reply> => treatyAction("AmendDraft", deps, caller, input);
export const markDraft = (deps: Deps, caller: Caller, input: unknown): Promise<Reply> => treatyAction("MarkDraft", deps, caller, input);
export const abandonDraft = (deps: Deps, caller: Caller, input: unknown): Promise<Reply> => treatyAction("AbandonDraft", deps, caller, input);
export const endAgreement = (deps: Deps, caller: Caller, input: unknown): Promise<Reply> => treatyAction("EndAgreement", deps, caller, input);
