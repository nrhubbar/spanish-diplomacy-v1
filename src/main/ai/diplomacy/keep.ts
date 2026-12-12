import { wouldBreach } from "../../engine/diplomacy/breach";
import { stance } from "../../engine/diplomacy/trust";
import { diplomacyOf } from "../../engine/diplomacy/state";
import type { RandomSource } from "../../engine/random";
import type {
  AiDiplomacyRules,
  Breach,
  FactionId,
  GameState,
  MoveOrder,
  Order,
  UnitId,
  Scenario,
  TerritoryId,
  TurnOutcome
} from "../../engine/types";
import { legalMoves } from "../orders/move";
import { validateMoveOrder } from "../../engine/validation";
import { groundIncome, motivesOf, treatyViewFor, wantOf, type TreatyView } from "./facts";
import { scoreTreaty } from "./score";
import type { ReasonRecord } from "../../engine/types";
import { suggestedPrice, priceConstantsOf } from "../../engine/economy/pricing";

/**
 * Keep or break. Each turn a computer player looks at the orders it has planned and asks the
 * engine (`wouldBreach`, the same reading the warning before an order and the income step use)
 * which promises they would break. For each it weighs what breaking gains against what it costs:
 * the trust it would lose over the turns that count, the worth of the agreement it would leave
 * (the score of staying in it), and the temperament's own price for breaking its word, which is
 * higher in the first turns of a game. A clear gain breaks it, a clear loss keeps it (the orders
 * that would break it are left out), a close call is left to the seeded stream. Either way it
 * writes a reason record, so no break is silent.
 */

export interface Kept {
  readonly orders: readonly Order[];
  readonly records: readonly ReasonRecord[];
}

const round = (value: number): number => Math.round(value * 100) / 100;

/** The treaty that formed an agreement, or the treaty itself, as the computer sees it. */
function termsOf(
  view: TreatyView,
  ref: string
):
  | {
      readonly clauses: readonly import("../../engine/types").Clause[];
      readonly endTurn: number;
      readonly parties: readonly FactionId[];
    }
  | undefined {
  const diplomacy = diplomacyOf(view.state);
  const pact = diplomacy.pacts?.find((candidate) => candidate.id === ref);
  const treaty = diplomacy.treaties.find((candidate) => candidate.id === (pact?.treatyId ?? ref));
  return treaty === undefined
    ? undefined
    : { clauses: treaty.clauses, endTurn: treaty.endTurn, parties: treaty.parties };
}

/** What staying in an agreement is worth to a side, without its margin or the cap veto (it asks no profit to keep its word, and the cap is judged at signing). */
export function stayScore(view: TreatyView, faction: FactionId, ref: string): number {
  const terms = termsOf(view, ref);
  if (terms === undefined) return 0;
  const left = Math.max(1, terms.endTurn - view.state.turnNumber + 1);
  const scored = scoreTreaty(view, faction, { clauses: terms.clauses, lifetime: left, parties: terms.parties });
  return round(
    scored.reasons
      .filter((reason) => reason.code !== "margin" && reason.code !== "veto-gift-cap")
      .reduce((sum, reason) => sum + reason.amount, 0)
  );
}

/** What a break costs in trust, in Funds: the victims' lost trust, and their friends' (through stance), over the turns that count. */
export function trustCost(view: TreatyView, rules: AiDiplomacyRules, breaker: FactionId, breach: Breach): number {
  const trustRules = view.scenario.diplomacy?.trust;
  if (trustRules === undefined) return 0;
  const diplomacy = diplomacyOf(view.state);
  let points = trustRules.broke.victim * breach.against.length;
  for (const faction of view.scenario.factions) {
    if (faction.id === breaker || breach.against.includes(faction.id)) continue;
    for (const victim of breach.against)
      points += trustRules.broke.others * Math.max(0, stance(trustRules, diplomacy, faction.id, victim));
  }
  return points * rules.breaks.trustPrice * rules.breaks.horizon;
}

/** What an attack on a territory gains: the ground's worth and what it wants, weighted by the odds of taking it. */
function attackGain(
  view: TreatyView,
  rules: AiDiplomacyRules,
  faction: FactionId,
  territoryId: TerritoryId,
  attackers: readonly MoveOrder[]
): number {
  const worth =
    suggestedPrice(
      { incomeFundsPerTurn: groundIncome(view, territoryId), type: "hand-over-ground" },
      { constants: priceConstantsOf(view.scenario) }
    ) + wantOf(view.scenario, motivesOf(view.scenario, faction), faction, territoryId);
  const force = attackers.reduce((sum, order) => sum + (view.state.units[order.unitId]?.strength ?? 0), 0);
  const defence = Object.values(view.state.units)
    .filter((unit) => unit.territoryId === territoryId && unit.factionId !== faction)
    .reduce((sum, unit) => sum + unit.strength, 0);
  const odds = Math.max(rules.breaks.oddsFloor, force / (force + defence + 1000));
  return worth * odds;
}

/** The orders a breach comes from: moves into its ground, and raids on its sites. */
const causes = (scenario: Scenario, breach: Breach, orders: readonly Order[], faction: FactionId): readonly Order[] =>
  orders.filter((order) => {
    if (breach.territoryId === undefined) return false;
    if (order.kind === "move") return order.to === breach.territoryId;
    if (order.kind === "air-mission" && order.mission.kind === "raid")
      return (
        scenario.index.subTerritories.get(order.mission.subTerritoryId)?.territoryId === breach.territoryId &&
        order.factionId === faction
      );
    return false;
  });

/** Decides the keep-or-break of every promise the planned orders would break. */
export function keepOrBreak(
  scenario: Scenario,
  board: GameState,
  faction: FactionId,
  orders: readonly Order[],
  random: RandomSource
): Kept {
  const rules = scenario.ai.diplomacy;
  if (rules === undefined || scenario.diplomacy === undefined) return { orders, records: [] };
  const view = treatyViewFor(scenario, board, faction);
  const breaches = wouldBreach(view.state, scenario, faction, orders);
  if (breaches.length === 0) return { orders, records: [] };
  const motives = motivesOf(scenario, faction);
  const turn = board.turnNumber;
  const records: ReasonRecord[] = [];
  let kept = [...orders];
  // An army given one duty is not given a second: two duties with one army would both be called kept, and only one order runs.
  const onDuty = new Set<UnitId>();
  for (const breach of breaches) {
    const attackers = causes(scenario, breach, kept, faction).filter(
      (order): order is MoveOrder => order.kind === "move"
    );
    const missed =
      breach.kind === "joint-attack-missed" ||
      breach.kind === "defence-missed" ||
      breach.kind === "stayed-in-pact" ||
      breach.kind === "payment-missed" ||
      breach.kind === "action-undelivered";
    const stay = stayScore(view, faction, breach.ref);
    const cost = trustCost(view, rules, faction, breach);
    const early = turn < rules.breaks.earlyTurns ? rules.breaks.earlyBonus : 0;
    const gain =
      breach.territoryId === undefined || missed ? 0 : attackGain(view, rules, faction, breach.territoryId, attackers);
    // A missed duty is kept by doing it, when it can: a promised attack on the named ground, or on the side that attacked a pact member.
    const duty = missed ? dutyFor(view, faction, breach, kept, onDuty) : undefined;
    const net = missed
      ? duty === undefined
        ? Number.NEGATIVE_INFINITY
        : 0
      : gain - cost - Math.max(0, stay) - motives.temperament.breakThreshold - early;
    const close = rules.scorer.closeCall;
    const breaks = missed ? duty === undefined : net > close || (net >= -close && random() < 0.5 + net / (2 * close));
    const base = {
      against: breach.against,
      breach: breach.kind,
      cost: round(cost),
      gain: round(gain),
      ref: breach.ref,
      stay: round(stay),
      turn,
      ...(breach.territoryId === undefined ? {} : { place: breach.territoryId })
    };
    if (breaks) {
      records.push({ ...base, kind: "broke" });
      continue;
    }
    records.push({ ...base, kind: "kept" });
    // The army that keeps the promise leaves whatever it was ordered to do.
    if (duty !== undefined) onDuty.add(duty.unitId);
    if (duty !== undefined)
      kept = [...kept.filter((order) => !("unitId" in order && order.unitId === duty.unitId)), duty];
    else {
      const taken = new Set(causes(scenario, breach, kept, faction));
      kept = kept.filter((order) => !taken.has(order));
    }
  }
  return { orders: kept, records };
}

const breachKey = (breach: Breach): string =>
  `${breach.ref}|${breach.kind}|${breach.breaker}|${breach.territoryId ?? ""}|${breach.against.join(",")}`;

/** The attack that keeps a missed duty, if it has one, by its strongest army that can march there: into the named ground, or into the ground of whoever attacked a pact member. */
function dutyFor(
  view: TreatyView,
  faction: FactionId,
  breach: Breach,
  orders: readonly Order[],
  onDuty: ReadonlySet<UnitId>
): MoveOrder | undefined {
  const diplomacy = diplomacyOf(view.state);
  const owed =
    diplomacy.pacts
      ?.find((pact) => pact.id === breach.ref)
      ?.owed?.filter((debt) => debt.by === faction && debt.due <= view.state.turnNumber) ?? [];
  const aggressors = new Set(owed.map((debt) => debt.vs));
  const wanted = (territoryId: TerritoryId): boolean =>
    territoryId === breach.territoryId ||
    [...aggressors].some(
      (side) =>
        (view.state.control[territoryId]?.kind === "controlled" &&
          (view.state.control[territoryId] as { readonly factionId?: FactionId }).factionId === side) ||
        Object.values(view.state.units).some((unit) => unit.factionId === side && unit.territoryId === territoryId)
    );
  const options = Object.values(view.state.units)
    .filter((unit) => unit.factionId === faction && !onDuty.has(unit.id))
    .sort((a, b) => b.strength - a.strength || (a.id < b.id ? -1 : 1));
  for (const unit of options) {
    // Only a march the rules allow keeps a duty: the raw routes also list aircraft (which rebase only
    // to an airfield of their side) and ways that need trucks the march would not take.
    for (const move of legalMoves(view.scenario, view.state, unit).filter(
      (order) => wanted(order.to) && validateMoveOrder(view.scenario, view.state, order).ok
    )) {
      // The march must not make any other promise missed or broken (an attack on a pact member, a passage abused, a duty the army was
      // already carrying out): the whole order set is judged again with it in, and any breach that was not there before bars it.
      const after = [...orders.filter((order) => !("unitId" in order && order.unitId === unit.id)), move];
      const known = new Set(wouldBreach(view.state, view.scenario, faction, orders).map(breachKey));
      const harms = wouldBreach(view.state, view.scenario, faction, after).some(
        (other) => !known.has(breachKey(other))
      );
      if (!harms) return move;
    }
  }
  return undefined;
}

/** What the turns' outcomes say it did last: the break records are kept on the computer's own side; this reads those that made the report. */
export const brokenBy = (outcomes: readonly TurnOutcome[], faction: FactionId): number =>
  outcomes.filter((outcome) => outcome.kind === "promise-broken" && outcome.breach.breaker === faction).length;
