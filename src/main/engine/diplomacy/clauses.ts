import { subTerritoriesOf } from "../lookup";
import { onGroundBoard } from "../units/lookup";
import { incomeFor } from "../economy/income";
import { closedBy } from "../manifest/conditions";
import { appliesTo, entryOf, isDone, itemOf } from "../manifest/items";
import { holdsWhole, holderOf } from "../partition/holders";
import type {
  Clause,
  DiplomacyRefusal,
  DiplomacyState,
  DiplomacyRules,
  FactionId,
  GameState,
  ItemId,
  ResourceId,
  Scenario,
  TerritoryId
} from "../types";
import { clauseFactions, diplomacyOf } from "./state";
import { diplomacyView } from "./view";
import { tradeLinked } from "./tradeLink";

/**
 * The rules of what a clause may say, judged against the board. One function serves both times it
 * is asked: when a player writes the clause (`viewer` is the sender, and only what the sender
 * can know about itself is checked: nobody learns another side's treasury from a refusal), and
 * at reveal (`viewer` is undefined: everything is checked, for every side, on the board as it
 * then stands).
 */

export interface ClauseContext {
  /** Items other treaties of this reveal have already given, which land at the training step: the receiver counts as holding them. */
  readonly incoming?: readonly { readonly itemId: string; readonly to: FactionId }[];
  readonly lifetime: number;
  readonly parties: readonly FactionId[];
  readonly rules: DiplomacyRules;
  readonly scenario: Scenario;
  readonly state: GameState;
  /** The sender, while a draft is written; undefined at reveal. */
  readonly viewer: FactionId | undefined;
}

const unique = (ids: readonly string[]): boolean => new Set(ids).size === ids.length;

function treasuryHolds(state: GameState, factionId: FactionId, resourceId: ResourceId, amount: number): boolean {
  return (state.treasuries[factionId]?.[resourceId] ?? 0) >= amount;
}

/** Whether this check may look at the giver's own private holdings. */
const mayLookAt = (context: ClauseContext, factionId: FactionId): boolean =>
  context.viewer === undefined || context.viewer === factionId;

function checkAmount(context: ClauseContext, resourceId: ResourceId, amount: number): DiplomacyRefusal | undefined {
  if (!context.scenario.resources.some((resource) => resource.id === resourceId)) return { code: "unknown-resource" };
  if (!Number.isInteger(amount) || amount < 1 || amount > context.rules.limits.maxAmount)
    return { code: "amount-out-of-range" };
  return undefined;
}

const knownTerritory = (scenario: Scenario, territoryId: TerritoryId): boolean =>
  scenario.index.territories.has(territoryId);

/**
 * The turns a clause may name: from the turn after signing to the treaty's last. Everything a
 * treaty does for the turns to come starts the turn after it is signed (as passage does).
 */
function turnInRange(context: ClauseContext, turn: number): boolean {
  return (
    Number.isInteger(turn) && turn > context.state.turnNumber && turn <= context.state.turnNumber + context.lifetime
  );
}

/**
 * The diplomacy state this check may read. A draft is judged for its sender on what the sender can
 * see (so no refusal tells of a treaty or pact the sender is not in); reveal judges on all of it.
 */
function knownTo(context: ClauseContext): DiplomacyState {
  if (context.viewer === undefined) return diplomacyOf(context.state);
  return diplomacyView(context.state.diplomacy, context.viewer) ?? diplomacyOf({});
}

function checkTransfer(
  context: ClauseContext,
  from: FactionId,
  resourceId: ResourceId,
  amount: number
): DiplomacyRefusal | undefined {
  const bad = checkAmount(context, resourceId, amount);
  if (bad !== undefined) return bad;
  return mayLookAt(context, from) && !treasuryHolds(context.state, from, resourceId, amount)
    ? { code: "payment-not-affordable" }
    : undefined;
}

function checkHandGround(
  context: ClauseContext,
  clause: Extract<Clause, { type: "hand-ground" }>
): DiplomacyRefusal | undefined {
  const { scenario, state } = context;
  if (!knownTerritory(scenario, clause.territoryId)) return { code: "unknown-territory" };
  const parts = subTerritoriesOf(scenario, clause.territoryId);
  if (parts.length === 0) {
    if (clause.subTerritoryId !== undefined) return { code: "unknown-territory" };
    const control = state.control[clause.territoryId];
    if (control?.kind !== "controlled" || control.factionId !== clause.from) return { code: "ground-not-held" };
  } else {
    const part = parts.find((sub) => sub.id === clause.subTerritoryId);
    if (part === undefined) return { code: "unknown-territory" };
    if (holderOf(scenario, state.subTerritories, part.id) !== clause.from) return { code: "ground-not-held" };
  }
  const garrisoned = Object.values(state.units).some(
    (unit) =>
      unit.factionId === clause.from &&
      unit.territoryId === clause.territoryId &&
      onGroundBoard(scenario, state.raised, unit.id)
  );
  return garrisoned ? { code: "ground-garrisoned" } : undefined;
}

function checkPassage(
  context: ClauseContext,
  clause: Extract<Clause, { type: "passage" }>
): DiplomacyRefusal | undefined {
  const { scenario, state, rules } = context;
  if (clause.territoryIds.length === 0 || clause.territoryIds.length > rules.limits.maxPassageTerritories)
    return { code: "too-many-territories", max: rules.limits.maxPassageTerritories };
  if (!unique(clause.territoryIds)) return { code: "unknown-territory" };
  for (const territoryId of clause.territoryIds) {
    if (!knownTerritory(scenario, territoryId)) return { code: "unknown-territory" };
    if (!holdsWhole(scenario, state, territoryId, clause.from)) return { code: "passage-not-held" };
  }
  return undefined;
}

/** Trade agreements each faction has in force (or is about to have, in this draft). */
function tradeCount(context: ClauseContext, factionId: FactionId, clauses: readonly Clause[]): number {
  const { state } = context;
  const inForce = knownTo(context)
    .treaties.filter((treaty) => treaty.endTurn >= state.turnNumber)
    .flatMap((treaty) => treaty.clauses);
  return [...inForce, ...clauses].filter(
    (clause) => clause.type === "trade-agreement" && (clause.a === factionId || clause.b === factionId)
  ).length;
}

/** The sides a clause would put into a pact: a new pact's members, or those who join one. */
function pactEntrants(clause: Clause, state: GameState): readonly FactionId[] {
  if (clause.type === "joint-attack") return clause.attackers;
  if (clause.type !== "non-aggression") return [];
  const joined =
    clause.pactId === undefined ? undefined : diplomacyOf(state).pacts?.find((pact) => pact.id === clause.pactId);
  return clause.pactId === undefined
    ? clause.members
    : clause.members.filter((id) => joined?.members.includes(id) !== true);
}

/**
 * What makes two pact clauses the same pact: the kind, the SET of sides (in any order), the pact
 * joined, and for an attack its ground and turn. The pact's type and secrecy do not: a clause
 * that only changes those cannot form a second pact from one treaty.
 */
const pactKey = (clause: Clause): string | undefined =>
  clause.type === "non-aggression"
    ? `n|${clause.pactId ?? ""}|${[...clause.members].sort().join(",")}`
    : clause.type === "joint-attack"
      ? `j|${[...clause.attackers].sort().join(",")}|${clause.territoryId}|${String(clause.turn)}`
      : undefined;

/**
 * A faction's pacts, and those every pact clause of the draft (this one included) would add,
 * against the scenario's limit; a sender is only told about its own. The same pact asked for twice
 * in one draft is refused, so a draft cannot count one promise many times.
 */
function checkPactRoom(context: ClauseContext, clause: Clause, all: readonly Clause[]): DiplomacyRefusal | undefined {
  const key = pactKey(clause);
  if (all.filter((candidate) => pactKey(candidate) === key).length > 1) return { code: "duplicate-clause" };
  const max = context.rules.limits.maxPacts;
  const existing = (id: FactionId): number =>
    (diplomacyOf(context.state).pacts ?? []).filter((pact) => pact.members.includes(id)).length;
  const added = (id: FactionId): number =>
    all.filter((candidate) => pactEntrants(candidate, context.state).includes(id)).length;
  return pactEntrants(clause, context.state).some((id) => mayLookAt(context, id) && existing(id) + added(id) > max)
    ? { code: "too-many-pacts", max }
    : undefined;
}

/** Joining a pact: the sender is in it, and every member is a party that signs the same treaty, with the whole membership named. */
function checkJoin(
  context: ClauseContext,
  clause: Extract<Clause, { type: "non-aggression" }>,
  pactId: string,
  all: readonly Clause[]
): DiplomacyRefusal | undefined {
  const pact = diplomacyOf(context.state).pacts?.find((candidate) => candidate.id === pactId);
  const seen = pact !== undefined && (context.viewer === undefined || pact.members.includes(context.viewer));
  if (!seen) return { code: "pact-unknown" };
  // An aggression pact is bound to one turn, and a join must be as public or as secret as the pact, or it would name its members.
  if (pact.type === "aggression" || (clause.secret === true) !== (pact.secret === true))
    return { code: "pact-not-joinable" };
  if (!pact.members.every((id) => clause.members.includes(id) && context.parties.includes(id)))
    return { code: "pact-not-joinable" };
  const joiners = clause.members.filter((id) => !pact.members.includes(id));
  return joiners.length === 0 ? { code: "pact-not-joinable" } : checkPactRoom(context, clause, all);
}

/**
 * Giving a Manifest item: a finished, tradeable, common item the giver really has (a bypassed one
 * gave nothing, so it has nothing to hand over), to a side it applies to that has not got it and
 * is not closed from it. Everything read here is public (a side's finished items), so a draft's
 * refusal tells the sender nothing about a rival's work in progress: items being built are never
 * looked at. Requirements are not checked: a traded item counts as done for the receiver as a bypass does.
 */
function checkGiveItem(
  context: ClauseContext,
  clause: Extract<Clause, { type: "give-item" }>,
  all: readonly Clause[]
): DiplomacyRefusal | undefined {
  const { scenario, state } = context;
  const itemId = clause.itemId as ItemId;
  const item = itemOf(scenario, itemId);
  if (item?.kind !== "common" || !item.tradeable) return { code: "item-not-tradeable" };
  if (
    all.filter((other) => other.type === "give-item" && other.to === clause.to && other.itemId === clause.itemId)
      .length > 1
  )
    return { code: "duplicate-clause" };
  if (!appliesTo(item, clause.to)) return { code: "item-not-for-receiver" };
  const held = entryOf(state, clause.from).done[itemId];
  if (held === undefined || held.bypassed === true) return { code: "item-not-held" };
  if (
    isDone(state, clause.to, itemId) ||
    context.incoming?.some((given) => given.to === clause.to && given.itemId === clause.itemId) === true
  )
    return { code: "item-already-held" };
  return closedBy(scenario, state, clause.to, itemId).length > 0 ? { code: "item-closed" } : undefined;
}

/** Checks one clause on its own, against the board and the scenario's limits. */
export function checkClause(
  context: ClauseContext,
  clause: Clause,
  all: readonly Clause[]
): DiplomacyRefusal | undefined {
  const { rules, scenario, state } = context;
  if (!rules.clauses.includes(clause.type)) return { code: "clause-not-allowed" };
  const named = clauseFactions(clause);
  if (!named.every((id) => context.parties.includes(id))) return { code: "clause-party-unknown" };
  switch (clause.type) {
    case "transfer":
    case "subsidy":
      if (clause.from === clause.to) return { code: "clause-same-side" };
      return checkTransfer(context, clause.from, clause.resourceId, clause.amount);
    case "hand-ground":
      return clause.from === clause.to ? { code: "clause-same-side" } : checkHandGround(context, clause);
    case "give-item":
      return clause.from === clause.to ? { code: "clause-same-side" } : checkGiveItem(context, clause, all);
    case "passage":
      return clause.from === clause.to ? { code: "clause-same-side" } : checkPassage(context, clause);
    case "trade-agreement": {
      if (clause.a === clause.b) return { code: "clause-same-side" };
      if (!tradeLinked(scenario, state, clause.a, clause.b)) return { code: "trade-not-linked" };
      const tooMany = [clause.a, clause.b].some((id) => tradeCount(context, id, all) > rules.trade.maxPerFaction);
      return tooMany ? { code: "too-many-trade-agreements", max: rules.trade.maxPerFaction } : undefined;
    }
    case "non-aggression":
      if (clause.members.length < 2 || !unique(clause.members)) return { code: "too-few-parties" };
      return clause.pactId === undefined
        ? checkPactRoom(context, clause, all)
        : checkJoin(context, clause, clause.pactId, all);
    case "joint-attack":
      if (clause.attackers.length < 2 || !unique(clause.attackers)) return { code: "too-few-parties" };
      if (!knownTerritory(scenario, clause.territoryId)) return { code: "unknown-territory" };
      return turnInRange(context, clause.turn) ? checkPactRoom(context, clause, all) : { code: "turn-out-of-range" };
    case "act-for-me": {
      if (clause.payer === clause.actor) return { code: "clause-same-side" };
      if (!knownTerritory(scenario, clause.action.territoryId)) return { code: "unknown-territory" };
      if (!turnInRange(context, clause.turn)) return { code: "turn-out-of-range" };
      return checkTransfer(context, clause.payer, clause.resourceId, clause.amount);
    }
    case "leave-pact": {
      // A draft is judged on the sender's own pacts and treaties only; another side's is checked at reveal.
      if (context.viewer !== undefined && context.viewer !== clause.party) return undefined;
      const known = knownTo(context);
      const members =
        known.pacts?.find((candidate) => candidate.id === clause.pactId)?.members ??
        known.treaties.find((candidate) => candidate.id === clause.pactId)?.parties;
      return members?.includes(clause.party) === true ? undefined : { code: "pact-unknown" };
    }
    case "open-books":
      return clause.viewer === clause.shown ? { code: "clause-same-side" } : undefined;
  }
}

/**
 * What each faction gives away in a set of clauses, per resource, for the gift cap: transfers out,
 * a subsidy for every turn it pays, a payment for an action asked, less transfers coming in. A
 * promise to pay (a subsidy or a request) never offsets anything: only money moved at the same
 * reveal does.
 */
export function netGiven(
  clauses: readonly Clause[],
  lifetime: number
): ReadonlyMap<FactionId, ReadonlyMap<ResourceId, number>> {
  const net = new Map<FactionId, Map<ResourceId, number>>();
  const add = (factionId: FactionId, resourceId: ResourceId, amount: number): void => {
    const row = net.get(factionId) ?? new Map<ResourceId, number>();
    row.set(resourceId, (row.get(resourceId) ?? 0) + amount);
    net.set(factionId, row);
  };
  for (const clause of clauses) {
    if (clause.type === "transfer") {
      add(clause.from, clause.resourceId, clause.amount);
      add(clause.to, clause.resourceId, -clause.amount);
    } else if (clause.type === "subsidy") {
      add(clause.from, clause.resourceId, clause.amount * lifetime);
    } else if (clause.type === "act-for-me") {
      add(clause.payer, clause.resourceId, clause.amount);
    }
  }
  return net;
}

/**
 * The gift cap: a one-sided transfer may not exceed the scenario's turns of the giver's income.
 * `already` is what the giver has given away in other treaties this same reveal. Income is read
 * from the board, which every side can see, so a refusal shows nothing private.
 */
export function checkGiftCap(
  context: ClauseContext,
  clauses: readonly Clause[],
  already: ReadonlyMap<FactionId, ReadonlyMap<ResourceId, number>> = new Map()
): DiplomacyRefusal | undefined {
  const { rules, scenario, state } = context;
  for (const [factionId, row] of netGiven(clauses, context.lifetime)) {
    for (const [resourceId, given] of row) {
      const total = given + (already.get(factionId)?.get(resourceId) ?? 0);
      if (total <= 0) continue;
      const max = Math.floor(
        rules.giftCap.turnsOfIncome * (incomeFor(scenario, state, factionId).paid[resourceId] ?? 0)
      );
      if (total > max)
        return { code: "gift-cap", max: Math.max(0, max - (already.get(factionId)?.get(resourceId) ?? 0)), resourceId };
    }
  }
  return undefined;
}

/** Every clause and the draft as a whole: the first refusal, or nothing. */
export function checkClauses(context: ClauseContext, clauses: readonly Clause[]): DiplomacyRefusal | undefined {
  const grounds = clauses.flatMap((clause) =>
    clause.type === "hand-ground" ? [`${clause.territoryId}|${clause.subTerritoryId ?? ""}`] : []
  );
  if (new Set(grounds).size !== grounds.length) return { code: "ground-named-twice" };
  for (const clause of clauses) {
    const refusal = checkClause(context, clause, clauses);
    if (refusal !== undefined) return refusal;
  }
  return checkGiftCap(context, clauses);
}
