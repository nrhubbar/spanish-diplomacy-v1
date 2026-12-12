import { onGroundBoard } from "../units/lookup";
import { citiesIn, subTerritoriesOf } from "../lookup";
import { controlFromHolders } from "../partition/holders";
import { flip } from "../partition/flips";
import type { Phase, TurnDraft } from "../phases/draft";
import { adjustTreasury } from "../resources";
import type {
  Clause,
  Crisis,
  DiplomacyRefusal,
  DiplomacyRules,
  DiplomacyTurnOutcome,
  FactionId,
  GameState,
  ItemId,
  Mark,
  ResourceId,
  Scenario,
  SubTerritoryChange,
  TerritoryId,
  Treaty,
  TreatyDraft,
  TreatyFailure
} from "../types";
import { draftBoard, openCrises } from "../d20/crisis";
import { hasMilitaryAccess, hostile } from "../d20/sides";
import { boardOf, withBoard } from "./board";
import { checkClause, checkGiftCap, netGiven } from "./clauses";
import { formPacts } from "./pacts";
import "./scratch";
import { diplomacyOf, publicSides, termsSize, withDiplomacy } from "./state";

/**
 * Step 1, after the orders are sorted and purchases paid: the marks are revealed. A draft every
 * party signed becomes a treaty in force and its binding clauses are carried out now (money,
 * ground, items; a paid-on-delivery request has its payment held). Any other draft fails, and its
 * parties are shown every mark. Every draft is gone afterwards. Drafts run in the order they were
 * made, each on the board the one before left.
 */

const publicClauses = (clauses: readonly Clause[]): readonly Clause[] =>
  clauses.filter((clause) => clause.secret !== true);

/** What the draft's givers must hold in each resource for the clauses that pay now, all together. */
function paymentShort(state: GameState, clauses: readonly Clause[]): boolean {
  const now = clauses.filter((clause) => clause.type === "transfer" || clause.type === "act-for-me");
  for (const [factionId, row] of netGivenGross(now)) {
    for (const [resourceId, amount] of row) if ((state.treasuries[factionId]?.[resourceId] ?? 0) < amount) return true;
  }
  return false;
}

/** The gross amount each faction pays out (nothing offset), per resource. */
function netGivenGross(clauses: readonly Clause[]): ReadonlyMap<FactionId, ReadonlyMap<ResourceId, number>> {
  const gross = new Map<FactionId, Map<ResourceId, number>>();
  for (const clause of clauses) {
    const [factionId, resourceId, amount] =
      clause.type === "transfer"
        ? [clause.from, clause.resourceId, clause.amount]
        : clause.type === "act-for-me"
          ? [clause.payer, clause.resourceId, clause.amount]
          : [];
    if (factionId === undefined || resourceId === undefined || amount === undefined) continue;
    const row = gross.get(factionId) ?? new Map<ResourceId, number>();
    row.set(resourceId, (row.get(resourceId) ?? 0) + amount);
    gross.set(factionId, row);
  }
  return gross;
}

function ledgerAdd(
  ledger: Map<FactionId, Map<ResourceId, number>>,
  clauses: readonly Clause[],
  lifetime: number
): void {
  for (const [factionId, row] of netGiven(clauses, lifetime)) {
    const mine = ledger.get(factionId) ?? new Map<ResourceId, number>();
    for (const [resourceId, amount] of row) mine.set(resourceId, (mine.get(resourceId) ?? 0) + amount);
    ledger.set(factionId, mine);
  }
}

/** Why a signed draft cannot run on the board as it now stands, or nothing. */
function failure(
  scenario: Scenario,
  rules: DiplomacyRules,
  board: GameState,
  draft: TreatyDraft,
  given: ReadonlyMap<FactionId, ReadonlyMap<ResourceId, number>>,
  incoming: readonly GivenItem[]
): TreatyFailure | undefined {
  if (draft.parties.some((id) => draft.marks[id] !== "signed")) return { code: "not-signed" };
  // A side may be party to only so many treaties at once; a draft naming one already at its cap fails alone.
  // Both limits are on the side's whole load of treaties: how many, and how many bytes they take.
  const inForce = diplomacyOf(board).treaties;
  const crowded = draft.parties.find((id) => {
    const mine = inForce.filter((treaty) => treaty.parties.includes(id));
    return (
      mine.length >= rules.limits.maxTreatiesPerSide ||
      mine.reduce((sum, treaty) => sum + termsSize(treaty), termsSize(draft)) > rules.limits.maxTreatyBytes
    );
  });
  if (crowded !== undefined) return { code: "too-many-treaties", factionId: crowded };
  const context = {
    incoming,
    lifetime: draft.lifetime,
    parties: draft.parties,
    rules,
    scenario,
    state: board,
    viewer: undefined
  };
  for (const clause of draft.clauses) {
    const refusal: DiplomacyRefusal | undefined = checkClause(context, clause, draft.clauses);
    if (refusal !== undefined)
      return refusal.code === "payment-not-affordable"
        ? { code: "payment-short" }
        : { code: "no-longer-valid", refusal };
  }
  if (paymentShort(board, draft.clauses)) return { code: "payment-short" };
  return checkGiftCap(context, draft.clauses, given) === undefined ? undefined : { code: "gift-cap" };
}

/** An item a treaty of this reveal gives: it lands at the training step. */
interface GivenItem {
  readonly from: FactionId;
  readonly itemId: ItemId;
  readonly to: FactionId;
}

interface Carried {
  readonly given: readonly GivenItem[];
  readonly board: GameState;
  readonly changes: readonly SubTerritoryChange[];
  readonly handed: readonly { readonly territoryId: TerritoryId; readonly from: FactionId; readonly to: FactionId }[];
  readonly outcomes: readonly DiplomacyTurnOutcome[];
}

/** Carries out the binding clauses that act at reveal. */
function carryOut(scenario: Scenario, start: GameState, treaty: Treaty): Carried {
  let board = start;
  const changes: SubTerritoryChange[] = [];
  const handed: { territoryId: TerritoryId; from: FactionId; to: FactionId }[] = [];
  const outcomes: DiplomacyTurnOutcome[] = [];
  const given: GivenItem[] = [];
  for (const clause of treaty.clauses) {
    if (clause.type === "transfer") {
      board = {
        ...board,
        treasuries: adjustTreasury(
          adjustTreasury(board.treasuries, clause.from, { [clause.resourceId]: -clause.amount }),
          clause.to,
          { [clause.resourceId]: clause.amount }
        )
      };
      outcomes.push({
        amount: clause.amount,
        cause: "transfer",
        from: clause.from,
        kind: "treaty-payment",
        resourceId: clause.resourceId,
        to: clause.to,
        treatyId: treaty.id
      });
    } else if (clause.type === "act-for-me") {
      board = {
        ...board,
        treasuries: adjustTreasury(board.treasuries, clause.payer, { [clause.resourceId]: -clause.amount })
      };
    } else if (clause.type === "give-item") {
      given.push({ from: clause.from, itemId: clause.itemId as ItemId, to: clause.to });
      outcomes.push({
        from: clause.from,
        itemId: clause.itemId,
        kind: "treaty-item",
        to: clause.to,
        treatyId: treaty.id
      });
    } else if (clause.type === "hand-ground") {
      const parts = subTerritoriesOf(scenario, clause.territoryId);
      if (parts.length === 0) {
        const cityControl = { ...board.cityControl };
        for (const city of citiesIn(scenario, clause.territoryId)) cityControl[city.id] = clause.to;
        board = {
          ...board,
          cityControl,
          control: { ...board.control, [clause.territoryId]: { factionId: clause.to, kind: "controlled" } }
        };
        handed.push({ territoryId: clause.territoryId, from: clause.from, to: clause.to });
      } else {
        const flipped = flip(
          board.subTerritories,
          parts.map((part) => part.id),
          clause.to,
          "treaty"
        );
        board = {
          ...board,
          ...controlFromHolders(scenario, flipped.holdings, board),
          subTerritories: flipped.holdings
        };
        handed.push({ territoryId: clause.territoryId, from: clause.from, to: clause.to });
        // A secret hand-over names its cause only to the sides that can read the clause.
        changes.push(
          ...(clause.secret === true
            ? flipped.changes.map((change) => ({ ...change, secretTo: treaty.parties }))
            : flipped.changes)
        );
      }
    }
  }
  return { board, changes, given, handed, outcomes };
}

/**
 * The signed drafts that will fail at reveal (not for want of a signature), found beforehand on the board as the turn begins, each draft on
 * the board the ones before left, as the reveal runs them. An ultimatum whose treaty will fail did not
 * take effect, whatever its target marked, so its attached orders are judged with this. (A purchase
 * made this turn is paid before the reveal and can still make a payment short: the settle step then
 * counts a signed ultimatum that failed as refused for the war.)
 */
export function failedAtReveal(scenario: Scenario, state: GameState): ReadonlySet<string> {
  const rules = scenario.diplomacy;
  const failed = new Set<string>();
  if (rules === undefined) return failed;
  let board = state;
  const given = new Map<FactionId, Map<ResourceId, number>>();
  const items: GivenItem[] = [];
  for (const entry of diplomacyOf(state).drafts) {
    const problem = failure(scenario, rules, board, entry, given, items);
    if (problem !== undefined) {
      // An unsigned draft is the targets' own answer; only a signed draft that cannot run is a failure of the treaty itself.
      if (problem.code !== "not-signed") failed.add(entry.id);
      continue;
    }
    const treaty: Treaty = {
      author: entry.author,
      clauses: entry.clauses,
      endTurn: state.turnNumber + entry.lifetime,
      id: `${entry.author}-t${entry.id.slice(entry.author.length + 1)}`,
      parties: entry.parties,
      signedTurn: state.turnNumber
    };
    const carried = carryOut(scenario, board, treaty);
    ledgerAdd(given, entry.clauses, entry.lifetime);
    const dip = diplomacyOf(carried.board);
    board = withDiplomacy(carried.board, { ...dip, treaties: [...dip.treaties, treaty] });
    items.push(...carried.given);
  }
  return failed;
}

export const revealTreaties: Phase = (draft: TurnDraft) => {
  const { scenario } = draft.input;
  const rules = scenario.diplomacy;
  const drafts = rules === undefined ? [] : diplomacyOf(draft.areaState).drafts;
  if (rules === undefined || drafts.length === 0) return draft;
  let board = boardOf(draft);
  const turn = board.turnNumber;
  const given = new Map<FactionId, Map<ResourceId, number>>();
  const outcomes: DiplomacyTurnOutcome[] = [];
  const changes: SubTerritoryChange[] = [];
  const handed: { territoryId: TerritoryId; from: FactionId; to: FactionId }[] = [];
  const items: GivenItem[] = [];
  for (const entry of drafts) {
    const problem = failure(scenario, rules, board, entry, given, items);
    if (problem !== undefined) {
      const shown: Partial<Record<FactionId, Mark | "unmarked">> = Object.fromEntries(
        entry.parties.map((id) => [id, entry.marks[id] ?? "unmarked"])
      );
      outcomes.push({
        draftId: entry.id,
        kind: "treaty-failed",
        marks: shown,
        parties: entry.parties,
        reason: problem
      });
      continue;
    }
    const treaty: Treaty = {
      author: entry.author,
      clauses: entry.clauses,
      endTurn: turn + entry.lifetime,
      id: `${entry.author}-t${entry.id.slice(entry.author.length + 1)}`,
      parties: entry.parties,
      signedTurn: turn,
      ...heldOf(entry.clauses)
    };
    const carried = carryOut(scenario, board, treaty);
    ledgerAdd(given, entry.clauses, entry.lifetime);
    const dip = diplomacyOf(carried.board);
    board = withDiplomacy(carried.board, { ...dip, treaties: [...dip.treaties, treaty] });
    board = withSalt(draft, board);
    const formed = formPacts(board, treaty);
    board = formed.board;
    changes.push(...carried.changes);
    handed.push(...carried.handed);
    items.push(...carried.given);
    outcomes.push({
      clauses: entry.clauses,
      endTurn: treaty.endTurn,
      kind: "treaty-signed",
      parties: entry.parties,
      treatyId: treaty.id
    });
    const open = publicClauses(entry.clauses);
    // The sides an outsider is told of are those a public clause names.
    if (open.length > 0)
      outcomes.push({
        clauses: open,
        endTurn: treaty.endTurn,
        kind: "treaty-announced",
        parties: publicSides(entry.clauses, entry.parties),
        treatyId: treaty.id
      });
    outcomes.push(...carried.outcomes, ...formed.outcomes);
  }
  const dip = diplomacyOf(board);
  const next = withBoard(draft, withDiplomacy(board, { ...dip, drafts: [] }));
  return {
    ...next,
    events: [...next.events, ...outcomes],
    scratch:
      handed.length === 0 && items.length === 0
        ? next.scratch
        : {
            ...next.scratch,
            diplomacy: { ...next.scratch.diplomacy, handed, ...(items.length === 0 ? {} : { items }) }
          },
    subTerritoryChanges: [...next.subTerritoryChanges, ...changes]
  };
};

function heldOf(clauses: readonly Clause[]): { readonly held?: readonly number[] } {
  const held = clauses.flatMap((clause, index) => (clause.type === "act-for-me" ? [index] : []));
  return held.length === 0 ? {} : { held };
}

/**
 * The control step keeps ground handed over by treaty where no army of a third side stands to take
 * it from the new holder. The giver's own units left inside are no reason to give it back: they
 * start a crisis instead (the receiver is the holder, the giver the other side), settled by Military
 * Access from the receiver or by moving them out. Handing a place to a side the giver is at war with
 * opens no crisis: they simply fight there.
 */
export const keepHandedGround: Phase = (draft) => {
  const handed = draft.scratch.diplomacy?.handed ?? [];
  if (handed.length === 0) return draft;
  const { scenario } = draft.input;
  const control = { ...draft.control.control };
  const cityControl = { ...draft.control.cityControl };
  const crises: Crisis[] = [];
  const rules = scenario.diplomacy;
  const board = draftBoard(draft);
  for (const { from, territoryId, to } of handed) {
    const standing = (factionId: FactionId): boolean =>
      Object.values(draft.armies).some(
        (unit) =>
          unit.territoryId === territoryId &&
          unit.factionId === factionId &&
          onGroundBoard(scenario, draft.input.start.raised, unit.id)
      );
    const others = Object.values(draft.armies).some(
      (unit) =>
        unit.territoryId === territoryId &&
        unit.factionId !== to &&
        unit.factionId !== from &&
        onGroundBoard(scenario, draft.input.start.raised, unit.id)
    );
    // A third side's army standing there is for the battles and the occupation to settle: this step neither fixes the control nor opens a crisis.
    if (others) continue;
    control[territoryId] = { factionId: to, kind: "controlled" };
    for (const city of citiesIn(scenario, territoryId)) cityControl[city.id] = to;
    if (
      rules !== undefined &&
      standing(from) &&
      !hostile(scenario, board, from, to) &&
      !hasMilitaryAccess(board, to, from)
    )
      crises.push({
        cause: "hand-over",
        deadlineTurn: board.turnNumber + rules.crisisTurns,
        holder: to,
        other: from,
        territoryId,
        turn: board.turnNumber
      });
  }
  return openCrises({ ...draft, control: { cityControl, control } }, crises);
};

/** The board with the game's diplomacy salt, drawn from the turn's diplomacy stream the first time a treaty is signed. */
function withSalt(draft: TurnDraft, board: GameState): GameState {
  const dip = diplomacyOf(board);
  if (dip.salt !== undefined) return board;
  const next = draft.input.streams("diplomacy", 0);
  const salt = Array.from({ length: 4 }, () =>
    Math.floor(next() * 0x100000000)
      .toString(16)
      .padStart(8, "0")
  ).join("");
  return withDiplomacy(board, { ...dip, salt });
}
