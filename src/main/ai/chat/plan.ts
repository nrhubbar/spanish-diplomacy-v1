import { actsFromOrders, groundFactions, wouldBreach } from "../../engine/diplomacy/breach";
import { priceConstantsOf, suggestedPrice } from "../../engine/economy/pricing";
import { bandOf } from "../../engine/chat/lines";
import { neighborsOf } from "../../engine/lookup";
import { diplomacyOf } from "../../engine/diplomacy/state";
import type {
  AskBody,
  Claim,
  FactionId,
  GameState,
  Order,
  Reason,
  Scenario,
  TerritoryId,
  TreatyDraft,
  UnitState,
  VoicesRules
} from "../../engine/types";
import {
  bordering,
  groundIncome,
  holderOfTerritory,
  incomeOf,
  motivesOf,
  strengthOf,
  trustIn,
  wantOf,
  type TreatyView
} from "../diplomacy/facts";
import { scoreTreaty } from "../diplomacy/score";

/**
 * Finding the truth: what a computer would say if it said everything, as a claim code and the
 * numbers behind it, from its own view only (the board it is shown, the public trust ledger and
 * pacts, its own motives) and from what is its own to know: the orders it has planned this turn and
 * its reason records. Nothing here reads another seat's private state, and nothing here is random.
 *
 * For the four questions about an intention (attack, pact, keep, join) each plan also holds the
 * claim a lie would make, and a lie is BUILT BY THE SAME GENERATOR AS A TRUTH: the function that
 * writes "I will attack X, with N thousand men" for a truth is run again, on a counterfactual (the
 * force it really sends at another side; what the same pact would fall short by with another side;
 * what joining against another side would gain it), and the side is relabelled. So a lie's place,
 * number and name come from the same joint distribution as a truth's and nothing stored tells them
 * apart. Where a lie would be plain from public data (saying yes to a pact at a trust it refuses
 * promises at) there is none, and the computer hedges instead.
 *
 * What it says of agreements it plans only from those the whole channel may read (the `audience`):
 * a public pact or treaty, or one every member of the channel is party to. Of a secret one it says
 * nothing at all and answers exactly as if there were none: a hedge would itself tell. The same
 * goes for a private draft.
 */

export interface Statement {
  readonly claim: Claim;
  readonly number?: number;
  readonly place?: TerritoryId;
  readonly side?: FactionId;
  readonly turn?: number;
}

export interface Plan {
  /** What a lie would claim, for a question about an intention; absent when the truth admits no lie. */
  readonly falsehood?: Statement;
  /** True when the truth is something a persona may want to keep to itself (a planned attack, a promise to be broken). */
  readonly hide: boolean;
  readonly truth: Statement;
}

/** What a computer knows of its own that a plan may read: the orders it has planned, only to say whether it means to attack, break a promise or join. */
export interface Own {
  readonly orders: readonly Order[];
}

/** The one draw a lie's numbers come from. The view a plan reads is already the channel's (`channelView.ts`). */
export interface Scope {
  /** 0 to 1, from the stream. */
  readonly spread: number;
}

const round = (value: number): number => Math.round(value);

/** What the channel may read of the agreements between two sides: whether there is one, and the end turn of a pact. The view holds only what it may. */
function agreements(
  view: TreatyView,
  a: FactionId,
  b: FactionId
): { readonly bound: boolean; readonly endTurn: number; readonly pacted: boolean } {
  const diplomacy = diplomacyOf(view.state);
  const pacts = (diplomacy.pacts ?? []).filter((pact) => pact.members.includes(a) && pact.members.includes(b));
  const treaties = diplomacy.treaties.filter((treaty) => treaty.parties.includes(a) && treaty.parties.includes(b));
  return {
    bound: pacts.length + treaties.length > 0,
    endTurn: Math.min(...pacts.map((pact) => pact.endTurn), 99),
    pacted: pacts.length > 0
  };
}

/** One of the other sides for which a statement holds, picked by the draw uniformly: where a counterfactual is found. */
function oneOf(
  view: TreatyView,
  left: readonly FactionId[],
  spread: number,
  holds: (side: FactionId) => boolean
): FactionId | undefined {
  const sides = view.scenario.factions.map((faction) => faction.id).filter((id) => !left.includes(id) && holds(id));
  return sides[Math.min(sides.length - 1, Math.floor(spread * sides.length))];
}

/** Sides a set of orders attacks, with the men going (thousands), read as the engine reads a breach. Public rules, own orders. */
export function attacksOf(
  scenario: Scenario,
  state: GameState,
  self: FactionId,
  orders: readonly Order[]
): ReadonlyMap<FactionId, number> {
  const found = new Map<FactionId, number>();
  const acts = actsFromOrders(
    scenario,
    state,
    orders.filter((order) => order.factionId === self)
  );
  for (const move of acts.advances) {
    const men = (state.units[move.unitId] as UnitState).strength / 1000;
    const against = new Set(groundFactions(scenario, state, move.to));
    against.delete(self);
    for (const side of against) found.set(side, (found.get(side) ?? 0) + men);
  }
  // A raid on a site is an attack too, with no army in it.
  const raided = new Set<FactionId | undefined>(
    acts.raids.map((raid) => state.subTerritories[raid.subTerritoryId]?.holder)
  );
  raided.delete(undefined);
  raided.delete(self);
  for (const side of raided as Set<FactionId>) found.set(side, found.get(side) ?? 0);
  return found;
}

/** The open draft between the computer and the asker in the channel's view: only one the channel may read is there. */
export function sharedDraft(view: TreatyView, self: FactionId, asker: FactionId): TreatyDraft | undefined {
  return diplomacyOf(view.state).drafts.find(
    (draft) => draft.ultimatum === undefined && draft.parties.includes(self) && draft.parties.includes(asker)
  );
}

/** The territory of a side's holdings that the computer wants most, and what the want is worth. */
function bestWantOn(
  view: TreatyView,
  self: FactionId,
  side: FactionId
): { readonly place?: TerritoryId; readonly worth: number } {
  const motives = motivesOf(view.scenario, self);
  let best: { readonly place?: TerritoryId; readonly worth: number } = { worth: 0 };
  for (const territory of view.scenario.territories) {
    if (holderOfTerritory(view, territory.id) !== side) continue;
    const worth = wantOf(view.scenario, motives, self, territory.id);
    if (worth > best.worth) best = { place: territory.id, worth };
  }
  return best;
}

const fearWeight = (view: TreatyView, self: FactionId, side: FactionId): number =>
  motivesOf(view.scenario, self).fears.find((fear) => fear.faction === side)?.weight ?? 0;

/** What joining an attack on a side is worth to the computer: the worth of the ground it covets there, and what it fears of them. */
export function joinGain(
  view: TreatyView,
  self: FactionId,
  side: FactionId
): { readonly gain: number; readonly place?: TerritoryId } {
  const want = bestWantOn(view, self, side);
  return {
    gain: want.worth + fearWeight(view, self, side) * 10,
    ...(want.place === undefined ? {} : { place: want.place })
  };
}

/** The trust at or below which a computer refuses promises; none where the scenario has no diplomacy. */
const waryLine = (view: TreatyView): number => view.scenario.diplomacy?.trust.wary ?? 0;

/** Whether the computer stands toward two sides in the same public band of trust: a counterfactual is only drawn from a side like the one named. */
const alike = (view: TreatyView, self: FactionId, a: FactionId, b: FactionId): boolean =>
  bandOf(view.scenario.voices as VoicesRules, trustIn(view, self, a)) ===
  bandOf(view.scenario.voices as VoicesRules, trustIn(view, self, b));

/** Whether an attack on a side is possible by what is public (what any true attack needs): its armies in or beside the side's ground, or its ground bordering. */
function inReach(view: TreatyView, self: FactionId, subject: FactionId): boolean {
  return reaches(view, self, subject) || bordering(view, self, subject);
}

/** Whether a join against a side could be true by what is public (what a true one needs): not a friend by trust or by a pact the channel can read. */
function notAFriend(view: TreatyView, self: FactionId, subject: FactionId): boolean {
  return (
    trustIn(view, self, subject) < (view.scenario.voices as VoicesRules).bands.neutral &&
    !agreements(view, self, subject).pacted
  );
}

/** Whether any of the computer's armies stand in or beside ground a side holds (the board is public). */
export function reaches(view: TreatyView, self: FactionId, subject: FactionId): boolean {
  const held = view.scenario.territories
    .map((territory) => territory.id)
    .filter((id) => holderOfTerritory(view, id) === subject);
  const near = new Set<TerritoryId>(
    held.flatMap((id) => [id, ...neighborsOf(view.scenario, id).map((neighbor) => neighbor.territoryId)])
  );
  return Object.values(view.state.units).some((unit) => unit.factionId === self && near.has(unit.territoryId));
}

/** What it says of an attack on a side, as a truth: the force it sends, else why it does not. */
function attackStatement(
  view: TreatyView,
  self: FactionId,
  subject: FactionId,
  attacks: ReadonlyMap<FactionId, number>
): Statement {
  if (attacks.has(subject))
    return { claim: "yes", number: Math.max(1, round(attacks.get(subject) as number)), side: subject };
  const pact = agreements(view, self, subject);
  return pact.pacted
    ? { claim: "no-pact", number: trustIn(view, self, subject), side: subject, turn: pact.endTurn }
    : { claim: "no-trust", number: trustIn(view, self, subject), side: subject };
}

function attackPlan(view: TreatyView, self: FactionId, subject: FactionId, own: Own, scope: Scope): Plan {
  const attacks = attacksOf(view.scenario, view.state, self, own.orders);
  const truth = attackStatement(view, self, subject, attacks);
  if (attacks.has(subject)) return { falsehood: attackStatement(view, self, subject, new Map()), hide: true, truth };
  // A bluff is the very sentence it would say of an attack it really is making, on another side, said of this one; and only of a side it could be attacking by what is public.
  const other =
    inReach(view, self, subject) && !agreements(view, self, subject).pacted
      ? oneOf(view, [self, subject], scope.spread, (side) => attacks.has(side) && alike(view, self, side, subject))
      : undefined;
  return {
    ...(other === undefined ? {} : { falsehood: { ...attackStatement(view, self, other, attacks), side: subject } }),
    hide: false,
    truth
  };
}

/** What it says of a pact with a side, as a truth. There is no lie about a pact: it cannot be judged, and it would lean on the public trust. */
function pactPlan(view: TreatyView, self: FactionId, asker: FactionId): Plan {
  const rules = view.scenario.ai.diplomacy;
  const trust = trustIn(view, self, asker);
  if (rules === undefined || trust <= waryLine(view))
    return { hide: false, truth: { claim: "no-wary", number: trust, side: asker } };
  const score = scoreTreaty(view, self, {
    clauses: [{ members: [self, asker], type: "non-aggression" }],
    lifetime: rules.drafting.lifetime,
    parties: [self, asker]
  }).score;
  return {
    hide: false,
    truth:
      score < 0
        ? { claim: "no-price", number: Math.max(1, Math.ceil(-score)), side: asker }
        : { claim: "yes", number: trust, side: asker }
  };
}

/** What breaking its word on ground is worth to it, from the board and its own wants (never from a record of a decision). */
function breakWorth(view: TreatyView, self: FactionId, place: TerritoryId): number {
  return Math.max(
    1,
    round(
      suggestedPrice(
        { incomeFundsPerTurn: groundIncome(view, place), type: "hand-over-ground" },
        { constants: priceConstantsOf(view.scenario) }
      ) + wantOf(view.scenario, motivesOf(view.scenario, self), self, place)
    )
  );
}

function keepPlan(view: TreatyView, self: FactionId, subject: FactionId, own: Own): Plan {
  // Whether its orders would break a promise to this side, read against the agreements the channel may read: a secret one is not in the view.
  const breach = wouldBreach(view.state, view.scenario, self, own.orders).find((candidate) =>
    candidate.against.includes(subject)
  );
  const kept: Statement = { claim: "yes", number: trustIn(view, subject, self), side: subject };
  if (breach !== undefined)
    return {
      falsehood: kept,
      hide: true,
      truth: {
        claim: "no",
        number: breach.territoryId === undefined ? 1 : breakWorth(view, self, breach.territoryId),
        ...(breach.territoryId === undefined ? {} : { place: breach.territoryId }),
        side: subject
      }
    };
  if (!agreements(view, self, subject).bound) return { hide: false, truth: { claim: "none", side: subject } };
  return { hide: false, truth: kept };
}

/** What it says of joining an attack on a side, as a truth: yes with what it would gain, no for a friend, no for too little. */
function joinStatement(view: TreatyView, self: FactionId, asker: FactionId, subject: FactionId): Statement {
  const { gain, place } = joinGain(view, self, subject);
  const friend =
    agreements(view, self, subject).pacted ||
    trustIn(view, self, subject) >= (view.scenario.voices as VoicesRules).bands.neutral;
  if (friend) return { claim: "no-friend", number: trustIn(view, self, subject), side: subject };
  if (gain > 0 && trustIn(view, self, asker) > waryLine(view))
    return { claim: "yes", number: Math.max(1, round(gain)), ...(place === undefined ? {} : { place }), side: subject };
  return { claim: "no-gain", number: round(gain), side: subject };
}

/** A territory a side holds, that a "yes" to joining against it may name: the one that pays most, as a want would be named. */
function heldBy(view: TreatyView, subject: FactionId): TerritoryId | undefined {
  return view.scenario.territories
    .map((territory) => territory.id)
    .filter((id) => holderOfTerritory(view, id) === subject)
    .sort((a, b) => groundIncome(view, b) - groundIncome(view, a))[0];
}

function joinPlan(view: TreatyView, self: FactionId, asker: FactionId, subject: FactionId, scope: Scope): Plan {
  const truth = joinStatement(view, self, asker, subject);
  if (truth.claim === "yes") {
    // The opposite sentence is the one it would say of another side for which it holds, said of this one.
    const other = oneOf(
      view,
      [self, subject],
      scope.spread,
      (side) => joinStatement(view, self, asker, side).claim === "no-gain" && alike(view, self, side, subject)
    );
    return {
      ...(other === undefined ? {} : { falsehood: { ...joinStatement(view, self, asker, other), side: subject } }),
      hide: false,
      truth
    };
  }
  // A false yes is told only of a side it could be against by what is public (not a friend, trust below neutral, no pact), and names a place that side holds.
  const likely = truth.claim === "no-gain" && notAFriend(view, self, subject);
  const other = likely
    ? oneOf(
        view,
        [self, subject],
        scope.spread,
        (side) => joinStatement(view, self, asker, side).claim === "yes" && alike(view, self, side, subject)
      )
    : undefined;
  const model = other === undefined ? undefined : joinStatement(view, self, asker, other);
  const place = heldBy(view, subject);
  const falsehood: Statement | undefined =
    model === undefined || (model.place !== undefined && place === undefined)
      ? undefined
      : { ...model, ...(model.place === undefined ? {} : { place: place as TerritoryId }), side: subject };
  return { ...(falsehood === undefined ? {} : { falsehood }), hide: false, truth };
}

function fearPlan(view: TreatyView, self: FactionId): Plan {
  const fears = [...motivesOf(view.scenario, self).fears]
    .filter((fear) => fear.faction !== self)
    .sort((a, b) => b.weight - a.weight || strengthOf(view, b.faction) - strengthOf(view, a.faction));
  const top = fears[0];
  if (top === undefined)
    return { hide: false, truth: { claim: "none", number: Math.max(1, round(strengthOf(view, self))) } };
  return {
    hide: false,
    truth: { claim: "named", number: Math.max(1, round(strengthOf(view, top.faction))), side: top.faction }
  };
}

function wantPlan(view: TreatyView, self: FactionId): Plan {
  const motives = motivesOf(view.scenario, self);
  const wanted = motives.wants
    .filter((want) => holderOfTerritory(view, want.territory) !== self)
    .sort((a, b) => b.value - a.value)[0];
  if (wanted === undefined)
    return { hide: false, truth: { claim: "none", number: Math.max(1, round(incomeOf(view, self))) } };
  const holder = holderOfTerritory(view, wanted.territory);
  return {
    hide: false,
    truth: {
      claim: "named",
      number: round(wanted.value),
      place: wanted.territory,
      ...(holder === undefined ? {} : { side: holder })
    }
  };
}

function friendPlan(view: TreatyView, self: FactionId, asker: FactionId): Plan {
  const rules = view.scenario.voices as VoicesRules;
  const others = view.scenario.factions.map((faction) => faction.id).filter((id) => id !== self);
  const patron = motivesOf(view.scenario, self).patron;
  const ranked = others
    .map((id) => ({ id, trust: trustIn(view, self, id) + (id === patron ? 0.5 : 0) + (id === asker ? 0.25 : 0) }))
    .sort((a, b) => b.trust - a.trust);
  const best = ranked[0] as { readonly id: FactionId };
  const trust = trustIn(view, self, best.id);
  return trust >= rules.bands.neutral
    ? { hide: false, truth: { claim: "named", number: trust, side: best.id } }
    : { hide: false, truth: { claim: "none", number: trust } };
}

function takePlan(view: TreatyView, self: FactionId, asker: FactionId): Plan {
  const draft = sharedDraft(view, self, asker);
  const margin = Math.max(0, round(motivesOf(view.scenario, self).temperament.margin));
  if (draft === undefined) return { hide: false, truth: { claim: "price", number: margin, side: asker } };
  const score = scoreTreaty(view, self, draft).score;
  return {
    hide: false,
    truth:
      score < 0
        ? { claim: "short", number: Math.max(1, Math.ceil(-score)), side: asker }
        : { claim: "signs", number: Math.max(1, round(score)), side: asker }
  };
}

function whyPlan(view: TreatyView, self: FactionId, asker: FactionId): Plan {
  const draft = sharedDraft(view, self, asker);
  if (draft === undefined) return { hide: false, truth: { claim: "none", side: asker } };
  const score = scoreTreaty(view, self, draft);
  // A draft it would sign has nothing to explain.
  if (score.score >= 0) return { hide: false, truth: { claim: "none", side: asker } };
  // A score below zero has a reason below zero; the heaviest names the refusal.
  const worst = [...score.reasons]
    .filter((reason) => reason.amount < 0)
    .sort((a, b) => a.amount - b.amount)[0] as Reason;
  const size = Math.max(1, Math.ceil(-worst.amount));
  const side = worst.side ?? asker;
  switch (worst.code) {
    case "veto-wary":
    case "breach-risk":
    case "promise-trust":
      return { hide: false, truth: { claim: "wary", number: trustIn(view, self, side), side } };
    case "war":
    case "war-avoided":
      return { hide: false, truth: { claim: "war", number: size, side } };
    case "leader-gain":
    case "leader-cold":
    case "leader-aimed":
      return { hide: false, truth: { claim: "leader", number: size, side } };
    case "veto-gift-cap":
      return { hide: false, truth: { claim: "cap", number: size } };
    case "margin":
      return { hide: false, truth: { claim: "margin", number: size } };
    default:
      return { hide: false, truth: { claim: "other", number: size } };
  }
}

/** The truth of a question, and what a lie would say. `view` must be the computer's own. */
export function planAnswer(
  view: TreatyView,
  self: FactionId,
  asker: FactionId,
  ask: AskBody,
  own: Own,
  scope: Scope
): Plan {
  if (view.self !== self) throw new Error("A computer player answers from its own view only.");
  const subject = ask.subject ?? asker;
  switch (ask.intent) {
    case "attack":
      return attackPlan(view, self, subject, own, scope);
    case "pact":
      return pactPlan(view, self, asker);
    case "keep":
      return keepPlan(view, self, subject, own);
    case "join":
      return joinPlan(view, self, asker, subject, scope);
    case "fear":
      return fearPlan(view, self);
    case "want":
      return wantPlan(view, self);
    case "friend":
      return friendPlan(view, self, asker);
    case "take":
      return takePlan(view, self, asker);
    case "why":
      return whyPlan(view, self, asker);
  }
}
