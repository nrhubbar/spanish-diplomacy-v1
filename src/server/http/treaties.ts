import type { FactionId, TreatyDraft } from "../../main/engine/types";
import type { ParsedRequest } from "./request";
import { parseCommand } from "../../main/game/commandSchema";
import { notPlaying } from "../../main/game/online";
import { applyCommand } from "../../main/game/service";
import type { DiplomacyActs, GameRecord, GameRefusal, PlayerCommand, PlayerId } from "../../main/game/types";
import { lateFor, mutate, unusedEntropy, type Decision, type Found, type Push } from "./load";
import { canonical, ok, refuse } from "./reply";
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

/** The code a refusal answers with: `bad-treaty` carries the engine's reason; two reasons are also codes of their own. */
function refusal(why: GameRefusal): Reply {
  if (why.code !== "bad-treaty") return refuse(why.code);
  const code =
    why.refusal.code === "draft-changed" || why.refusal.code === "party-committed" ? why.refusal.code : "bad-treaty";
  return refuse(code, why.refusal);
}

const actsOf = (record: GameRecord): DiplomacyActs =>
  record.diplomacyActs?.turn === record.state.turnNumber
    ? record.diplomacyActs
    : { by: {}, turn: record.state.turnNumber };

const termsOf = (draft: {
  readonly clauses: unknown;
  readonly lifetime: number;
  readonly parties: unknown;
  readonly public?: true;
  readonly ultimatum?: unknown;
}): string =>
  canonical({
    clauses: draft.clauses,
    lifetime: draft.lifetime,
    parties: draft.parties,
    public: draft.public,
    ultimatum: draft.ultimatum
  });

const draftsOf = (record: GameRecord): readonly TreatyDraft[] => record.state.diplomacy?.drafts ?? [];

/** The players who hold these seats, once each. */
export function holders(record: GameRecord, factions: readonly FactionId[]): readonly PlayerId[] {
  const players = factions.flatMap((id) => {
    const seat = Object.hasOwn(record.seats, id) ? record.seats[id] : undefined;
    return seat?.kind === "human" ? [seat.playerId] : [];
  });
  return [...new Set(players)];
}

/**
 * Who is told: exactly the seats whose own view of the diplomacy changed (the view they would be sent, compared before and after),
 * so a change a seat cannot read (a mark of another party, the hidden orders of an ultimatum, a secret clause in a draft it is not
 * party to) tells it nothing, and a field added to the view later is covered without a special case here. Each player once.
 */
function pushOf(before: GameRecord, after: GameRecord): Push {
  const seen = (record: GameRecord, id: FactionId): string => JSON.stringify(diplomacyShape(record, id) ?? null);
  const changed = (Object.keys(after.seats) as FactionId[]).filter((id) => seen(before, id) !== seen(after, id));
  return { kind: "treaty", to: holders(after, changed) };
}

/** What every treaty action names: the game, the seat acting and the turn. */
type TreatyRequest = ParsedRequest<
  "AbandonDraft" | "AmendDraft" | "CreateDraft" | "EndAgreement" | "MarkDraft" | "SetWarCase"
>;
type TreatyCommand = Extract<
  PlayerCommand,
  { kind: "abandon-treaty" | "draft-treaty" | "end-agreement" | "mark-treaty" | "war-case" }
>;

const treatyKinds: ReadonlySet<PlayerCommand["kind"]> = new Set([
  "abandon-treaty",
  "draft-treaty",
  "end-agreement",
  "mark-treaty",
  "war-case"
]);
const isTreaty = (command: PlayerCommand): command is TreatyCommand => treatyKinds.has(command.kind);

const seatOf = (body: TreatyRequest) => ({ factionId: body.factionId, turnNumber: body.turnNumber });

export const createDraft = (deps: Deps, caller: Caller, body: ParsedRequest<"CreateDraft">): Promise<Reply> =>
  treatyAction(deps, caller, body, { ...seatOf(body), body: body.body, kind: "draft-treaty" }, body.requestId);

export const amendDraft = (deps: Deps, caller: Caller, body: ParsedRequest<"AmendDraft">): Promise<Reply> =>
  treatyAction(deps, caller, body, {
    ...seatOf(body),
    body: body.body,
    draftId: body.draftId,
    kind: "draft-treaty",
    revision: body.revision
  });

export const markDraft = (deps: Deps, caller: Caller, body: ParsedRequest<"MarkDraft">): Promise<Reply> =>
  treatyAction(deps, caller, body, {
    ...seatOf(body),
    draftId: body.draftId,
    kind: "mark-treaty",
    mark: body.mark,
    revision: body.revision
  });

export const abandonDraft = (deps: Deps, caller: Caller, body: ParsedRequest<"AbandonDraft">): Promise<Reply> =>
  treatyAction(deps, caller, body, { ...seatOf(body), draftId: body.draftId, kind: "abandon-treaty" });

export const endAgreement = (deps: Deps, caller: Caller, body: ParsedRequest<"EndAgreement">): Promise<Reply> =>
  treatyAction(deps, caller, body, {
    ...seatOf(body),
    agreementId: body.agreementId,
    how: body.how,
    kind: "end-agreement",
    ...(body.undo === true ? { undo: true } : {})
  });

export const setWarCase = (deps: Deps, caller: Caller, body: ParsedRequest<"SetWarCase">): Promise<Reply> =>
  treatyAction(deps, caller, body, {
    ...seatOf(body),
    against: body.against,
    kind: "war-case",
    ...(body.drop === true ? { drop: true } : {}),
    ...(body.undo === true ? { undo: true } : {})
  });

/** The answer to a seat: its view of the diplomacy, and the draft the action made or named. Nothing to show is an empty view. */
const answer =
  (factionId: FactionId, draftId?: string) =>
  (record: GameRecord): Reply => {
    const diplomacy = diplomacyShape(record, factionId) ?? { drafts: [], treaties: [] };
    return ok({ diplomacy, ...(draftId === undefined ? {} : { draftId }), version: record.version });
  };

/**
 * Runs one treaty command (built from the body, parsed by the game's own `commandSchema`, which
 * judges a draft's body whole) and saves it with the seat's count of commands this turn.
 */
async function treatyAction(
  deps: Deps,
  caller: Caller,
  body: TreatyRequest,
  command: unknown,
  request?: string
): Promise<Reply> {
  return mutate(deps, caller, body, async (found): Promise<Decision> => {
    const stopped = notPlaying(found.record);
    if (stopped !== undefined) return refuse(stopped.code);
    const late = await lateFor(deps, found.record);
    if (late !== undefined) return late;
    const parsed = parseCommand(command);
    if (!parsed.ok || !isTreaty(parsed.command)) return refuse("malformed");
    return decide(deps, found, parsed.command, request);
  });
}

/** A repeat of something already done, answered as it stands: the same create request, or an amendment to terms the draft already holds. */
function repeated(found: Found, command: TreatyCommand, request: string | undefined): Reply | undefined {
  const { factionId } = command;
  if (!found.seats.includes(factionId)) return undefined;
  const prior = actsOf(found.record).requests?.[factionId];
  if (request !== undefined && prior?.id === request) return answer(factionId, prior.draftId)(found.record);
  // Only for the author: the terms include the attached orders of an ultimatum, which no other party may test a guess against.
  if (command.kind !== "draft-treaty" || command.draftId === undefined) return undefined;
  const { draftId } = command;
  const draft = draftsOf(found.record).find((one) => one.id === draftId && one.author === factionId);
  return draft !== undefined && termsOf(draft) === termsOf(command.body)
    ? answer(factionId, draft.id)(found.record)
    : undefined;
}

function decide(deps: Deps, found: Found, command: TreatyCommand, request: string | undefined): Decision {
  const { record } = found;
  const { factionId } = command;
  const repeat = repeated(found, command, request);
  if (repeat !== undefined) return repeat;
  const result = applyCommand(found.scenario, record, found.actor.playerId, command, deps.now(), unusedEntropy);
  if (!result.ok) return refusal(result.refusal);
  const made = draftsOf(result.record).find((draft) => !draftsOf(record).some((old) => old.id === draft.id));
  const draftId = made?.id ?? ("draftId" in command ? command.draftId : undefined);
  // A repeat of something already done changes nothing: a mark given again, an agreement ended the same way again.
  if (canonical(result.record.state.diplomacy) === canonical(record.state.diplomacy))
    return answer(factionId, draftId)(record);
  const acts = actsOf(record);
  if ((acts.by[factionId] ?? 0) >= maxTreatyCommands) return refuse("draft-limit");
  const requests =
    request !== undefined && made !== undefined
      ? { ...acts.requests, [factionId]: { draftId: made.id, id: request } }
      : acts.requests;
  const next: GameRecord = {
    ...result.record,
    diplomacyActs: {
      by: { ...acts.by, [factionId]: (acts.by[factionId] ?? 0) + 1 },
      ...(requests === undefined ? {} : { requests }),
      turn: record.state.turnNumber
    }
  };
  return { push: pushOf(record, next), record: next, reply: answer(factionId, draftId) };
}
