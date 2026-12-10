import type { Phase } from "../phases/draft";
import type {
  Breach,
  DiplomacyTurnOutcome,
  FactionId,
  GameState,
  Order,
  PlayerSubmission,
  Scenario,
  TreatyDraft
} from "../types";
import { omit } from "../objects";
import { validateOrder } from "../validation";
import { groundFactions } from "./breach";
import { failedAtReveal } from "./reveal";
import { declareWar } from "./pacts";
import "./scratch";
import { diplomacyOf, withDiplomacy } from "./state";
import { Ledger } from "./trust";

/**
 * Ultimatums: a draft that carries orders to run only if a target refuses it or leaves
 * it unmarked. The marks at the start of the turn decide, as for any treaty. If every target
 * signed, the orders are dropped. If any did not, the orders run as the sender's own in this
 * turn's reveal, and the sender and that target are at war from these results on. An ultimatum with
 * no orders is a bluff that still ends in war.
 *
 * An attached order for a unit the sender also ordered elsewhere, or that no longer validates, is
 * dropped: the sender's own orders always stand, and an attached order never disbands an army.
 */

export interface UltimatumPlan {
  readonly author: FactionId;
  readonly draftId: string;
  /** Attached orders left out, and those added to the sender's orders. */
  readonly dropped: number;
  readonly parties: readonly FactionId[];
  /** The targets that did not sign. */
  readonly refusedBy: readonly FactionId[];
  /** Targets that signed it, but whose treaty fails at reveal: the signature did not take effect, so they count as refusing. */
  readonly unpaid: readonly FactionId[];
  readonly run: readonly Order[];
  /** Every clause of the demand is secret: the ledger's line about it is read by its two sides alone. */
  readonly secret: boolean;
}

/**
 * The sides an attached order is aimed at, so that a signer is never attacked for complying.
 * A move is aimed at the sides that hold or stand on its destination (a march through ground on
 * the way aims at nobody; only where it ends counts). A raid is aimed at the holder of the site;
 * a patrol, support or recon mission at the sides holding or standing on its territory. The
 * sender itself is never counted. Nothing aimed at: an order into unheld or contested-by-none ground.
 */
function aimedAt(scenario: Scenario, state: GameState, order: Order): ReadonlySet<FactionId> {
  const found = new Set<FactionId>();
  if (order.kind === "move") for (const id of groundFactions(scenario, state, order.to)) found.add(id);
  else if (order.kind === "air-mission") {
    const { mission } = order;
    if (mission.kind === "raid") {
      const holder = state.subTerritories[mission.subTerritoryId]?.holder;
      if (holder !== undefined) found.add(holder);
    } else for (const id of groundFactions(scenario, state, mission.territoryId)) found.add(id);
  }
  found.delete((order as { readonly factionId: FactionId }).factionId);
  return found;
}

/**
 * Each ultimatum on the board as the turn begins, with what its answer does. If any target refused
 * or left it unmarked, an attached order runs unless everything it is aimed at is a side that
 * signed: an order against a signer is dropped, and one aimed at nobody in particular, or at a
 * side outside the ultimatum, runs. A dropped order leaves no trace anywhere a signer can read.
 */
export function planUltimatums(
  scenario: Scenario,
  state: GameState,
  submissions: readonly PlayerSubmission[]
): readonly UltimatumPlan[] {
  const ultimatums = diplomacyOf(state).drafts.filter(
    (draft): draft is TreatyDraft & { readonly ultimatum: NonNullable<TreatyDraft["ultimatum"]> } =>
      draft.ultimatum !== undefined
  );
  if (ultimatums.length === 0) return [];
  const failed = failedAtReveal(scenario, state);
  const used = new Set(
    submissions.flatMap((submission) => submission.orders.flatMap((order) => ("unitId" in order ? [order.unitId] : [])))
  );
  return ultimatums.map((draft) => {
    const broken = failed.has(draft.id);
    const refusedBy = draft.parties.filter((id) => id !== draft.author && (broken || draft.marks[id] !== "signed"));
    const unpaid = draft.parties.filter((id) => id !== draft.author && broken && draft.marks[id] === "signed");
    const signers = new Set(
      draft.parties.filter((id) => id !== draft.author && !broken && draft.marks[id] === "signed")
    );
    const run: Order[] = [];
    if (refusedBy.length > 0) {
      for (const order of draft.ultimatum.orders) {
        if (!("unitId" in order) || used.has(order.unitId) || !validateOrder(scenario, state, order).ok) continue;
        const aimed = aimedAt(scenario, state, order);
        if (aimed.size > 0 && [...aimed].every((id) => signers.has(id))) continue;
        used.add(order.unitId);
        run.push(order);
      }
    }
    return {
      author: draft.author,
      draftId: draft.id,
      dropped: draft.ultimatum.orders.length - run.length,
      parties: draft.parties,
      refusedBy,
      run,
      unpaid,
      secret: draft.clauses.every((clause) => clause.secret === true)
    };
  });
}

/**
 * Step 1's orders. A refused ultimatum's orders that run are ordinary executed orders of the
 * sender: they follow its own orders in its place in the list, with nothing marking them as
 * attached, so no record of the turn tells them from orders it gave itself.
 */
export function ordersWithUltimatums(
  scenario: Scenario,
  state: GameState,
  submissions: readonly PlayerSubmission[]
): readonly Order[] {
  if (scenario.diplomacy === undefined) return submissions.flatMap((submission) => submission.orders);
  const plans = planUltimatums(scenario, state, submissions);
  const runBy = (factionId: FactionId): readonly Order[] =>
    plans.filter((plan) => plan.author === factionId).flatMap((plan) => plan.run);
  const absent = plans
    .filter((plan) => !submissions.some((submission) => submission.factionId === plan.author))
    .flatMap((plan) => plan.run);
  return [...submissions.flatMap((submission) => [...submission.orders, ...runBy(submission.factionId)]), ...absent];
}

/**
 * After the treaties are revealed: each ultimatum is answered, a refusal is war, and "issued" is
 * entered in the ledger. A target that was timed out, or is offline, has left its draft unmarked
 * and so counts as refusing (the proposal's rule: an unmarked draft is Refused). The sender, not
 * the target, leaves the pacts they share; the breach that costs is judged at the income step
 * against the pacts as they stood when the turn began.
 */
export const settleUltimatums =
  (plans: readonly UltimatumPlan[]): Phase =>
  (draft) => {
    const rules = draft.input.scenario.diplomacy;
    if (rules === undefined || plans.length === 0) return draft;
    const { turnNumber } = draft.input.start;
    let board = withDiplomacy(draft.input.start, diplomacyOf(draft.areaState));
    const ledger = new Ledger(rules.trust, diplomacyOf(board).trust);
    const outcomes: DiplomacyTurnOutcome[] = [];
    const breaches: Breach[] = [];
    for (const plan of plans) {
      // What every party reads says nothing of orders; only the author learns what became of them.
      // A purchase this turn can make a payment short after the plan was made: a signed ultimatum whose treaty failed is a refusal for the war too.
      const late =
        plan.refusedBy.length === 0 &&
        draft.events.some(
          (event) =>
            event.kind === "treaty-failed" && event.draftId === plan.draftId && event.reason.code !== "not-signed"
        );
      const refusedBy = late ? plan.parties.filter((id) => id !== plan.author) : plan.refusedBy;
      const unpaid = late ? refusedBy : plan.unpaid;
      outcomes.push({
        author: plan.author,
        draftId: plan.draftId,
        kind: "ultimatum-answered",
        parties: plan.parties,
        refusedBy,
        ...(unpaid.length === 0 ? {} : { unpaid })
      });
      outcomes.push({
        author: plan.author,
        draftId: plan.draftId,
        kind: "ultimatum-orders",
        ordersDropped: plan.dropped,
        ordersRun: plan.run.length
      });
      const flag = plan.secret ? { secret: true as const } : {};
      for (const target of plan.parties.filter((id) => id !== plan.author)) {
        ledger.add(target, plan.author, -rules.trust.ultimatum);
        ledger.note({
          change: -rules.trust.ultimatum,
          from: plan.author,
          kind: "ultimatum",
          ...flag,
          to: target,
          turn: turnNumber
        });
      }
      for (const target of refusedBy) {
        const war = declareWar(board, plan.author, target, turnNumber);
        board = war.board;
        outcomes.push(...war.outcomes);
        breaches.push(...war.breaches);
        if (war.outcomes.length > 0)
          ledger.note({ change: 0, from: plan.author, kind: "war", to: target, turn: turnNumber });
      }
    }
    const saved = ledger.close();
    const rest = omit(diplomacyOf(board), "trust");
    const areaState = withDiplomacy(draft.areaState, { ...rest, ...(saved === undefined ? {} : { trust: saved }) });
    const handed = draft.scratch.diplomacy?.handed ?? [];
    return {
      ...draft,
      events: [...draft.events, ...outcomes],
      scratch: {
        ...draft.scratch,
        diplomacy: { breaches: [...(draft.scratch.diplomacy?.breaches ?? []), ...breaches], handed }
      },
      areaState
    };
  };
