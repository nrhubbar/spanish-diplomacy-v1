import { estimateAttack } from "../../engine/combat";
import { crisesOf, hasMilitaryAccess } from "../../engine/d20/sides";
import { diplomacyOf } from "../../engine/diplomacy/state";
import { atWar } from "../../engine/diplomacy/trust";
import type {
  AiDiplomacyRules,
  Clause,
  Crisis,
  DraftBody,
  FactionId,
  GameState,
  MoveOrder,
  Order,
  ResourceId,
  Scenario,
  TreatyDraft
} from "../../engine/types";
import { fightingValue } from "../../engine/d20/rules";
import { canFight } from "../../engine/units/fighting";
import { legalMoves } from "../orders/move";
import type { TreatyView } from "./facts";
import { estimateTreaty, scoreTreaty, verdictOf } from "./score";
import { hostility } from "./value";

/**
 * A computer player in a crisis (two sides in one place after a combined attack, without Military
 * Access between them). Before the deadline it drafts the Military Access that settles it: the
 * holder grants it, the other side asks for it, with the least payment the holder's own scoring
 * would take. It drafts only what its own score does not refuse, and what no computer party
 * would refuse: the alternative is war, so a close call is worth sending. At the deadline, with
 * no access in force or assured (`accessAssured`), the side that came in either withdraws (moves every unit out,
 * to its own ground where it can, else where no one defends) or stays and goes to war: it stays only against a side it is hostile to
 * (a rival, or one it distrusts) and only where its units' attack there is at least the holder's
 * defence there. The holder never leaves its own ground; without access it is war.
 */

/** The crises a side is in that are still open: not settled by access, and not already a war. */
export function openCrisesFor(state: GameState, faction: FactionId): readonly Crisis[] {
  return crisesOf(state).filter(
    (crisis) =>
      (crisis.holder === faction || crisis.other === faction) &&
      !atWar(diplomacyOf(state), crisis.holder, crisis.other) &&
      !hasMilitaryAccess(state, crisis.holder, crisis.other, crisis.territoryId)
  );
}

/** The Military Access that would settle the crisis, alone or paid for by the side asking. */
export function accessBodies(
  view: TreatyView,
  rules: AiDiplomacyRules,
  faction: FactionId,
  crisis: Crisis,
  lifetime: number
): readonly DraftBody[] {
  const access: Clause = { from: crisis.holder, territoryIds: [crisis.territoryId], to: crisis.other, type: "passage" };
  const parties = [faction, faction === crisis.holder ? crisis.other : crisis.holder];
  const plain: DraftBody = { clauses: [access], lifetime, parties };
  if (faction === crisis.holder) return [plain];
  const resourceId = view.scenario.diplomacy?.trade.resourceId as ResourceId;
  const priced = (amount: number): DraftBody => ({
    clauses: [access, { amount, from: faction, resourceId, to: crisis.holder, type: "transfer" }],
    lifetime,
    parties
  });
  const most = Math.min(view.scenario.diplomacy?.limits.maxAmount ?? 1, 30);
  const least = Array.from({ length: most }, (_, i) => i + 1).find(
    (amount) => estimateTreaty(view, crisis.holder, priced(amount)).score >= rules.drafting.minScore
  );
  return least === undefined ? [plain] : [plain, priced(least)];
}

/** The first access body the side would send: its own verdict and every computer party's estimate short of a refusal. */
export function crisisProposal(
  view: TreatyView,
  rules: AiDiplomacyRules,
  faction: FactionId,
  crisis: Crisis,
  lifetime: number,
  computers: readonly FactionId[]
): DraftBody | undefined {
  const refused = (party: FactionId, body: DraftBody): boolean =>
    verdictOf(
      view.scenario,
      party === faction ? scoreTreaty(view, faction, body).score : estimateTreaty(view, party, body).score
    ) === "refuse";
  return accessBodies(view, rules, faction, crisis, lifetime).find((body) =>
    body.parties.every((party) => (party !== faction && !computers.includes(party)) || !refused(party, body))
  );
}

const settles =
  (crisis: Crisis) =>
  (draft: TreatyDraft): boolean =>
    draft.clauses.some(
      (clause) =>
        clause.type === "passage" &&
        clause.from === crisis.holder &&
        clause.to === crisis.other &&
        clause.territoryIds.includes(crisis.territoryId)
    );

/** Whether access is drafted between the pair for the place (signed or still open). */
export function accessDrafted(state: GameState, crisis: Crisis): boolean {
  return diplomacyOf(state).drafts.some(settles(crisis));
}

/**
 * Whether the access drafted will settle the crisis this turn, as the side that came in can tell
 * (the holder's mark is hidden from it): the holder offered it, or the holder is a computer whose
 * public estimate signs it.
 * A close call or a person's answer is no assurance: at the deadline it withdraws rather than risk war.
 */
export function accessAssured(view: TreatyView, crisis: Crisis, computers: readonly FactionId[]): boolean {
  return diplomacyOf(view.state)
    .drafts.filter(settles(crisis))
    .some(
      (draft) =>
        draft.author === crisis.holder ||
        draft.marks[crisis.holder] === "signed" ||
        (computers.includes(crisis.holder) &&
          verdictOf(view.scenario, estimateTreaty(view, crisis.holder, draft).score) === "sign")
    );
}

/** At a crisis's deadline: whether the side that came in stays and goes to war: hostile to the holder, and its attack there at least the holder's defence. */
export function choosesWar(view: TreatyView, crisis: Crisis): boolean {
  const { scenario, state } = view;
  // What each would fight with there: the side that came in attacks, the holder defends.
  const value = (side: FactionId, role: "attack" | "defence"): number =>
    Object.values(state.units)
      .filter(
        (unit) =>
          unit.factionId === side &&
          unit.territoryId === crisis.territoryId &&
          canFight(scenario, state.raised, unit.id)
      )
      .reduce((sum, unit) => sum + fightingValue(scenario, state.raised, unit, role), 0);
  return (
    hostility(view, crisis.other, crisis.holder) >= 0.7 &&
    value(crisis.other, "attack") >= value(crisis.holder, "defence")
  );
}

/** The moves that take every unit of the side out of the crisis's place, where no one defends, replacing their planned orders. */
export function withdrawFrom(
  scenario: Scenario,
  state: GameState,
  faction: FactionId,
  crisis: Crisis,
  orders: readonly Order[]
): readonly Order[] {
  const leaving = Object.values(state.units)
    .filter((unit) => unit.factionId === faction && unit.territoryId === crisis.territoryId)
    .sort((a, b) => (a.id < b.id ? -1 : 1));
  const moves: MoveOrder[] = [];
  for (const unit of leaving) {
    // Somewhere no one defends: ground it holds whole first, then ground its own units (or a host's) stand in, then empty ground.
    const kinds = legalMoves(scenario, state, unit)
      .filter((order) => order.to !== crisis.territoryId)
      .map((order) => ({ kind: estimateAttack(scenario, state, faction, [unit.id], order.to).kind, order }));
    const held = (order: MoveOrder): boolean => {
      const control = state.control[order.to];
      return control?.kind === "controlled" && control.factionId === faction;
    };
    const home = (
      kinds.find(({ kind, order }) => kind === "reinforcement" && held(order)) ??
      kinds.find(({ kind }) => kind === "reinforcement") ??
      kinds.find(({ kind }) => kind === "unopposed")
    )?.order;
    if (home !== undefined) moves.push(home);
  }
  const moved = new Set(moves.map((order) => order.unitId));
  return [...orders.filter((order) => !("unitId" in order && moved.has(order.unitId))), ...moves];
}
