import { checkDraftBody, createDraft, markDraft } from "../../engine/diplomacy/drafts";
import { diplomacyOf } from "../../engine/diplomacy/state";
import type { RandomSource } from "../../engine/random";
import type {
  AiDiplomacyRules,
  Clause,
  DraftBody,
  FactionId,
  GameState,
  ItemId,
  MoveOrder,
  Order,
  ResourceId,
  Scenario,
  TerritoryId,
  TurnOutcome,
  UnitId
} from "../../engine/types";
import { answerUltimatum } from "./answer";
import { accessDrafted, crisisProposal, openCrisesFor } from "./crisis";
import {
  bordering,
  exposure,
  fearOf,
  nearTo,
  reachOf,
  holderOfTerritory,
  motivesOf,
  strengthOf,
  treatyViewFor,
  trustIn,
  type TreatyView
} from "./facts";
import { estimateTreaty, scoreTreaty, verdictOf } from "./score";
import { aiThresholdsOf } from "./thresholds";
import { hostility } from "./value";
import { neighborsOf } from "../../engine/lookup";
import { closedBy } from "../../engine/manifest/conditions";
import { appliesTo, entryOf, isDone, itemOf } from "../../engine/manifest/items";

/**
 * Drafting: during planning a computer player proposes treaties from its motives, a few a turn,
 * and not again to a side that refused it lately. Every draft goes through the same commands a
 * person's would (`draft-treaty`, then `mark-treaty`), so the engine's checks (limits, bytes,
 * clause rules, open drafts) apply to it as to anyone. It sends a draft only when its own score is
 * well above the close-call band and every computer party would score it so too, so a treaty a
 * computer drafts is one every computer party would itself sign. Ultimatums are rare, and carry
 * only orders it would really run.
 */

/**
 * The two treaty commands a computer sends, in the shape of the game's own `draft-treaty` and
 * `mark-treaty` commands, and judged by the same engine functions the game's command handler calls
 * (`createDraft`, `markDraft`): the engine's limits, clause rules and bytes apply to it as to a person.
 */
export type TreatyCommand =
  | {
      readonly body: DraftBody;
      readonly factionId: FactionId;
      readonly kind: "draft-treaty";
      readonly turnNumber: number;
    }
  | {
      readonly draftId: string;
      readonly factionId: FactionId;
      readonly kind: "mark-treaty";
      readonly mark: "signed";
      readonly revision: number;
      readonly turnNumber: number;
    };

/** Applies a command to the board being planned on, or says it was refused. */
function applyTreaty(
  scenario: Scenario,
  state: GameState,
  command: TreatyCommand,
  ordered: ReadonlySet<UnitId>
): { readonly ok: true; readonly state: GameState } | { readonly ok: false } {
  const result =
    command.kind === "draft-treaty"
      ? createDraft(scenario, state, command.factionId, command.body, ordered, new Set())
      : markDraft(state, command.factionId, command.draftId, command.mark, command.revision);
  return result.ok ? { ok: true, state: result.state } : { ok: false };
}

export interface DraftingInput {
  readonly computers: readonly FactionId[];
  /** The outcomes each past turn showed it, oldest first (a computer remembers only what its faction saw). */
  readonly history: Readonly<Partial<Record<FactionId, readonly (readonly TurnOutcome[])[]>>>;
  /** Each computer's planned orders; ultimatums take some of them. */
  readonly orders: Readonly<Partial<Record<FactionId, readonly Order[]>>>;
  readonly random: (factionIndex: number) => RandomSource;
  readonly scenario: Scenario;
  readonly state: GameState;
}

export interface Drafted {
  /** The commands applied, in order. */
  readonly commands: readonly TreatyCommand[];
  /** Each computer's orders, less any an ultimatum took. */
  readonly orders: Readonly<Partial<Record<FactionId, readonly Order[]>>>;
  readonly state: GameState;
}

const key = (parties: readonly FactionId[]): string => [...parties].sort().join("|");

/** Sides that failed to sign a draft this faction was in, in the last turns: do not ask again at once. */
function recentFailures(
  history: readonly (readonly TurnOutcome[])[],
  turn: number,
  cooldown: number
): ReadonlySet<string> {
  const failed = new Set<string>();
  history.forEach((outcomes, index) => {
    if (index + 1 < turn - cooldown) return;
    for (const outcome of outcomes)
      if (outcome.kind === "treaty-failed" && outcome.reason.code === "not-signed") failed.add(key(outcome.parties));
  });
  return failed;
}

const quiet = (view: TreatyView, a: FactionId, b: FactionId): boolean =>
  !(diplomacyOf(view.state).wars ?? []).some(([x, y]) => (x === a && y === b) || (x === b && y === a));

/** Whether a treaty in force or an open draft already holds this kind of agreement between these sides. */
function alreadyHeld(view: TreatyView, body: DraftBody): boolean {
  const diplomacy = diplomacyOf(view.state);
  const same = (clause: Clause, other: Clause): boolean =>
    clause.type === other.type &&
    (clause.type === "trade-agreement" || clause.type === "non-aggression") &&
    key(clauseSides(clause)) === key(clauseSides(other));
  const held = [
    ...diplomacy.treaties.filter((treaty) => treaty.endTurn >= view.state.turnNumber).map((treaty) => treaty.clauses),
    ...diplomacy.drafts.map((draft) => draft.clauses)
  ];
  return (
    body.clauses.some((clause) => held.some((others) => others.some((other) => same(clause, other)))) ||
    (diplomacy.pacts ?? []).some((pact) =>
      body.clauses.some((clause) => clause.type === "non-aggression" && key(clause.members) === key(pact.members))
    )
  );
}

const clauseSides = (clause: Clause): readonly FactionId[] =>
  clause.type === "trade-agreement" ? [clause.a, clause.b] : clause.type === "non-aggression" ? clause.members : [];

/** The tradeable items one side holds finished (not bypassed) that the other may take: common, for it, not yet held, not closed to it. */
export function giveable(view: TreatyView, from: FactionId, to: FactionId): readonly ItemId[] {
  const held = entryOf(view.state, from).done;
  return (Object.keys(held) as ItemId[])
    .filter((id) => {
      const item = itemOf(view.scenario, id);
      return (
        item?.kind === "common" &&
        item.tradeable &&
        held[id]?.bypassed !== true &&
        appliesTo(item, to) &&
        !isDone(view.state, to, id) &&
        closedBy(view.scenario, view.state, to, id).length === 0
      );
    })
    .sort();
}

/** A swap of tradeable items between friends, or an item for the least payment the other side would take. */
function itemTrades(
  view: TreatyView,
  rules: AiDiplomacyRules,
  faction: FactionId,
  other: FactionId,
  lifetime: number
): readonly DraftBody[] {
  const parties = [faction, other];
  const mine = giveable(view, faction, other)[0];
  if (mine === undefined) return [];
  const give = (from: FactionId, to: FactionId, itemId: ItemId): Clause => ({ from, itemId, to, type: "give-item" });
  const theirs = giveable(view, other, faction)[0];
  if (theirs !== undefined)
    return [{ clauses: [give(faction, other, mine), give(other, faction, theirs)], lifetime, parties }];
  const resourceId = view.scenario.diplomacy?.trade.resourceId as ResourceId;
  const priced = (amount: number): DraftBody => ({
    clauses: [give(faction, other, mine), { amount, from: other, resourceId, to: faction, type: "transfer" }],
    lifetime,
    parties
  });
  const most = Math.min(view.scenario.diplomacy?.limits.maxAmount ?? 1, aiThresholdsOf(view.scenario).transferCap);
  const asked = Array.from({ length: most }, (_, i) => most - i).find(
    (amount) => estimateTreaty(view, other, priced(amount)).score >= rules.drafting.minScore
  );
  return asked === undefined ? [] : [priced(asked)];
}

/** Whether every side in the list has an army that may march into the ground now. */
function both(view: TreatyView, sides: readonly FactionId[], territoryId: TerritoryId): boolean {
  return sides.every((side) =>
    Object.values(view.state.units).some(
      (unit) => unit.factionId === side && nearTo(view, unit, territoryId) && reachOf(view, unit).has(territoryId)
    )
  );
}

/** Treaties in force that name a side (those the view shows), and drafts it is a party to, for the cap on treaties per side. */
function treatyLoad(view: TreatyView, side: FactionId): number {
  const diplomacy = diplomacyOf(view.state);
  return diplomacy.treaties.filter((treaty) => treaty.parties.includes(side) && treaty.endTurn >= view.state.turnNumber)
    .length;
}

/** The treaties this side might propose to one other, from its motives. */
export function proposals(
  view: TreatyView,
  rules: AiDiplomacyRules,
  faction: FactionId,
  other: FactionId,
  lifetime: number,
  tradeItems = false
): readonly DraftBody[] {
  const found: DraftBody[] = [];
  const parties = [faction, other];
  const motives = motivesOf(view.scenario, faction);
  const limits = aiThresholdsOf(view.scenario);
  const draft = (clauses: readonly Clause[], parts: readonly FactionId[] = parties): DraftBody => ({
    clauses,
    lifetime,
    parties: parts
  });
  // Trade.
  found.push(draft([{ a: faction, b: other, type: "trade-agreement" }]));
  // Peace with a neighbour it fears, or a defensive pact with a friend against a shared enemy.
  const feared = fearOf(motives, other) >= limits.fearLevel || exposure(view, other, faction) > 0;
  const friend = trustIn(view, faction, other) >= limits.friendTrust;
  if (feared || friend) found.push(draft([{ members: parties, type: "non-aggression" }]));
  if (friend && bordering(view, faction, other))
    found.push(draft([{ members: parties, pact: "defensive", type: "non-aggression" }]));
  // A coalition of three with the two best friends, against the rival.
  // Joining a pact a friend is already in.
  for (const pact of diplomacyOf(view.state).pacts ?? []) {
    if (
      pact.members.includes(other) &&
      !pact.members.includes(faction) &&
      pact.type !== "aggression" &&
      pact.members.length < rules.drafting.perTurn + 6
    ) {
      const members = [...pact.members, faction];
      found.push(draft([{ members, pactId: pact.id, type: "non-aggression" }], members));
    }
  }
  // A subsidy to a friend that is poorer, with peace.
  if (friend) {
    const resourceId = view.scenario.diplomacy?.trade.resourceId as ResourceId;
    found.push(
      draft([
        { amount: Math.max(1, rules.drafting.subsidy), from: faction, resourceId, to: other, type: "subsidy" },
        { members: parties, type: "non-aggression" }
      ])
    );
  }
  if (friend && tradeItems) found.push(...itemTrades(view, rules, faction, other, lifetime));
  // Passage toward ground it covets that a rival holds, through this side's ground beside it, paid for.
  for (const want of motives.wants) {
    const holder = holderOfTerritory(view, want.territory);
    if (
      holder === undefined ||
      holder === faction ||
      holder === other ||
      hostility(view, faction, holder) < limits.hatedLevel
    )
      continue;
    const through = neighborsOf(view.scenario, want.territory)
      .map((neighbor) => neighbor.territoryId)
      .filter((id) => holderOfTerritory(view, id) === other);
    if (through.length === 0) continue;
    const passage: Clause = { from: other, to: faction, type: "passage" };
    const resourceId = view.scenario.diplomacy?.trade.resourceId as ResourceId;
    // The least payment the other side's own scoring would take, found by looking: its price is the first amount it would sign.
    const priced = (amount: number): DraftBody =>
      draft([passage, { amount, from: faction, resourceId, to: other, type: "transfer" }]);
    const least = Array.from(
      { length: Math.min(view.scenario.diplomacy?.limits.maxAmount ?? 1, aiThresholdsOf(view.scenario).transferCap) },
      (_, i) => i + 1
    ).find((amount) => estimateTreaty(view, other, priced(amount)).score >= rules.drafting.minScore);
    if (least !== undefined) found.push(priced(least));
    // A joint attack on that ground next turn, with this side as one of the attackers: only where both have an army beside it now.
    if (friend && lifetime >= 2 && both(view, parties, want.territory))
      found.push(
        draft([
          { attackers: parties, territoryId: want.territory, turn: view.state.turnNumber + 1, type: "joint-attack" }
        ])
      );
  }
  return found;
}

/**
 * Whether a draft is only peace between two sides: its one clause is a new pact naming both, which
 * ends their war when signed (joining a pact does not), and it is not an ultimatum. Nothing rides
 * along: no subsidy, payment or ground, which a side at war would read as a demand.
 */
const onlyPeace = (body: DraftBody, a: FactionId, b: FactionId): boolean => {
  const [clause, ...rest] = body.clauses;
  return (
    body.ultimatum === undefined &&
    rest.length === 0 &&
    clause?.type === "non-aggression" &&
    clause.pactId === undefined &&
    clause.members.includes(a) &&
    clause.members.includes(b)
  );
};

/** Whether this side offers the draft to the other: anything to a side it is not at war with, only peace to one it is. */
export const offerable = (view: TreatyView, faction: FactionId, other: FactionId, body: DraftBody): boolean =>
  quiet(view, faction, other) || onlyPeace(body, faction, other);

/** The sides in order of most promising partner, so the cheap cases come first: friends and neighbours. A side at war is asked only for peace. */
function partners(view: TreatyView, faction: FactionId): readonly FactionId[] {
  return view.scenario.factions
    .map((entry) => entry.id)
    .filter((id) => id !== faction)
    .sort(
      (a, b) =>
        trustIn(view, faction, b) +
          10 * Math.min(3, exposure(view, b, faction) + exposure(view, faction, b)) -
          (trustIn(view, faction, a) + 10 * Math.min(3, exposure(view, a, faction) + exposure(view, faction, a))) ||
        (a < b ? -1 : 1)
    );
}

/** The most the computer player proposes to partners in a turn; the draft count is the data's. */
export function draftForComputers(input: DraftingInput): Drafted {
  const { computers, scenario } = input;
  const rules = scenario.ai.diplomacy;
  if (rules === undefined || scenario.diplomacy === undefined)
    return { commands: [], orders: input.orders, state: input.state };
  let state = input.state;
  const commands: TreatyCommand[] = [];
  const orders: Partial<Record<FactionId, readonly Order[]>> = { ...input.orders };
  scenario.factions.forEach((entry, index) => {
    const faction = entry.id;
    if (!computers.includes(faction)) return;
    const ordered = new Set<UnitId>(
      (orders[faction] ?? []).flatMap((order) => ("unitId" in order ? [order.unitId] : []))
    );
    const made = proposeFor(
      scenario,
      rules,
      input.state,
      state,
      faction,
      input.history[faction] ?? [],
      orders[faction] ?? [],
      ordered,
      input.random(index),
      computers
    );
    for (const proposal of made) {
      // The orders an ultimatum carries are taken from the faction's own plan: it cannot order a unit twice.
      // One ultimatum a turn on any side, from any author, and none on a side that has one open already.
      if (
        proposal.body.ultimatum !== undefined &&
        diplomacyOf(state).drafts.some(
          (open) =>
            open.ultimatum !== undefined &&
            proposal.body.parties.some((party) => party !== faction && open.parties.includes(party))
        )
      )
        continue;
      const taken = new Set(
        (proposal.body.ultimatum?.orders ?? []).flatMap((order) => ("unitId" in order ? [order.unitId] : []))
      );
      const free = new Set([...ordered].filter((id) => !taken.has(id)));
      const created = applyTreaty(
        scenario,
        state,
        { body: proposal.body, factionId: faction, kind: "draft-treaty", turnNumber: state.turnNumber },
        free
      );
      if (!created.ok) continue;
      commands.push({ body: proposal.body, factionId: faction, kind: "draft-treaty", turnNumber: state.turnNumber });
      state = created.state;
      if (proposal.body.ultimatum !== undefined) {
        orders[faction] = (orders[faction] ?? []).filter((order) => !("unitId" in order && taken.has(order.unitId)));
        continue;
      }
      pinAttackers(state, treatyViewFor(scenario, input.state, faction), proposal.body, computers, orders);
      const draft = diplomacyOf(state)
        .drafts.filter((candidate) => candidate.author === faction)
        .at(-1);
      if (draft === undefined) continue;
      const mark: TreatyCommand = {
        draftId: draft.id,
        factionId: faction,
        kind: "mark-treaty",
        mark: "signed",
        revision: draft.revision,
        turnNumber: state.turnNumber
      };
      const marked = applyTreaty(scenario, state, mark, ordered);
      if (marked.ok) {
        commands.push(mark);
        state = marked.state;
      }
    }
  });
  return { commands, orders, state };
}

/**
 * A joint attack is kept by an army that can march into the ground when its turn comes, so for the
 * turn it is proposed each computer attacker's strongest such army keeps still: it is not sent
 * away on an order that would leave it out of reach.
 */
function pinAttackers(
  state: GameState,
  view: TreatyView,
  body: DraftBody,
  computers: readonly FactionId[],
  orders: Partial<Record<FactionId, readonly Order[]>>
): void {
  for (const clause of body.clauses) {
    if (clause.type !== "joint-attack") continue;
    for (const attacker of clause.attackers.filter((side) => computers.includes(side))) {
      const strongest = Object.values(state.units)
        .filter(
          (unit) =>
            unit.factionId === attacker &&
            nearTo(view, unit, clause.territoryId) &&
            reachOf(view, unit).has(clause.territoryId)
        )
        .sort((a, b) => b.strength - a.strength || (a.id < b.id ? -1 : 1))[0];
      if (strongest !== undefined)
        orders[attacker] = (orders[attacker] ?? []).filter(
          (order) => !("unitId" in order && order.unitId === strongest.id)
        );
    }
  }
}

interface Proposal {
  readonly body: DraftBody;
  readonly score: number;
}

function proposeFor(
  scenario: Scenario,
  rules: AiDiplomacyRules,
  base: GameState,
  board: GameState,
  faction: FactionId,
  history: readonly (readonly TurnOutcome[])[],
  planned: readonly Order[],
  ordered: ReadonlySet<UnitId>,
  random: RandomSource,
  computers: readonly FactionId[]
): readonly Proposal[] {
  // Views are made on the board as the turn opened: drafts made since change nothing a score reads, and views are costly.
  const view = treatyViewFor(scenario, base, faction);
  const { drafting } = rules;
  const turn = board.turnNumber;
  const avoided = recentFailures(history, turn, drafting.cooldown);
  const open = diplomacyOf(board).drafts.filter((draft) => draft.parties.includes(faction));
  const ceiling = scenario.diplomacy?.limits.maxOpenDrafts ?? 0;
  const room = Math.min(drafting.perTurn, ceiling - open.filter((draft) => draft.author === faction).length);
  if (room <= 0) return [];
  const lifetime = Math.min(drafting.lifetime, scenario.diplomacy?.limits.maxLifetime ?? drafting.lifetime);
  const chosen: Proposal[] = [];
  const asked = new Set<FactionId>();
  const sure = (score: number): boolean => verdictOf(scenario, score) === "sign" && score >= drafting.minScore;
  // A crisis first: the Military Access that settles it, before war comes at its deadline.
  for (const crisis of openCrisesFor(base, faction)) {
    const partner = crisis.holder === faction ? crisis.other : crisis.holder;
    if (chosen.length >= room || asked.has(partner) || accessDrafted(board, crisis)) continue;
    const body = crisisProposal(view, rules, faction, crisis, lifetime, computers);
    if (body === undefined || checkDraftBody(scenario, board, faction, body, ordered) !== undefined) continue;
    chosen.push({ body, score: scoreTreaty(view, faction, body).score });
    asked.add(partner);
  }
  const sent = ultimatumProposal(view, board, rules, faction, planned, history, ordered);
  if (sent !== undefined && random() < aiThresholdsOf(view.scenario).ultimatumOdds) chosen.push(sent);
  // Trading an item is rare: one turn in four it weighs one.
  const tradeItems = random() < aiThresholdsOf(view.scenario).tradeItemOdds;
  for (const other of partners(view, faction).slice(0, drafting.partners)) {
    if (chosen.length >= room) break;
    if (asked.has(other)) continue;
    const cap = scenario.diplomacy?.limits.maxTreatiesPerSide ?? 0;
    if (treatyLoad(view, faction) >= cap || treatyLoad(view, other) >= cap) continue;
    if (
      avoided.has(key([faction, other])) ||
      open.some((draft) => draft.parties.includes(other) && draft.parties.length === 2)
    )
      continue;
    let best: Proposal | undefined;
    for (const body of proposals(view, rules, faction, other, lifetime, tradeItems)) {
      if (alreadyHeld(view, body) || !offerable(view, faction, other, body)) continue;
      const mine = scoreTreaty(view, faction, body).score;
      if (!sure(mine)) continue;
      if (!body.parties.every((party) => party === faction || sure(estimateTreaty(view, party, body).score))) continue;
      if (checkDraftBody(scenario, board, faction, body, ordered) !== undefined) continue;
      if (best === undefined || mine > best.score || (mine === best.score && random() < 0.5))
        best = { body, score: mine };
    }
    if (best !== undefined) {
      chosen.push(best);
      best.body.parties.forEach((party) => asked.add(party));
    }
  }
  return chosen;
}

/** A rare ultimatum: only where its own planned moves already go into a neighbour's ground with a force that out-weighs it, and what it asks the neighbour would sign. */
function ultimatumProposal(
  view: TreatyView,
  board: GameState,
  rules: AiDiplomacyRules,
  faction: FactionId,
  planned: readonly Order[],
  history: readonly (readonly TurnOutcome[])[],
  ordered: ReadonlySet<UnitId>
): Proposal | undefined {
  const { ultimatum } = rules;
  const turn = view.state.turnNumber;
  const scenario = view.scenario;
  const diplomacy = scenario.diplomacy;
  if (
    diplomacy === undefined ||
    turn < ultimatum.firstTurn ||
    ordered.size === 0 ||
    diplomacy.limits.maxUltimatums <= 0
  )
    return undefined;
  const recent = (diplomacyOf(view.state).trust?.entries ?? []).some(
    (entry) => entry.kind === "ultimatum" && entry.from === faction && entry.turn > turn - ultimatum.every
  );
  const sentLately =
    recent ||
    history.some(
      (outcomes, index) =>
        index + 1 > turn - ultimatum.every &&
        outcomes.some((outcome) => outcome.kind === "ultimatum-orders" && outcome.author === faction)
    );
  if (sentLately) return undefined;
  const moves = planned.filter((order): order is MoveOrder => order.kind === "move");
  const byTarget = new Map<TerritoryId, MoveOrder[]>();
  for (const order of moves) {
    const holder = holderOfTerritory(view, order.to);
    if (holder === undefined || holder === faction || !quiet(view, faction, holder)) continue;
    byTarget.set(order.to, [...(byTarget.get(order.to) ?? []), order]);
  }
  const ranked = [...byTarget].sort(([a], [b]) => (a < b ? -1 : 1));
  for (const [target, attached] of ranked) {
    const holder = holderOfTerritory(view, target) as FactionId;
    const reach = attached.reduce((sum, order) => sum + (view.state.units[order.unitId]?.strength ?? 0), 0) / 1000;
    const standing =
      Object.values(view.state.units)
        .filter((unit) => unit.factionId === holder && unit.territoryId === target)
        .reduce((sum, unit) => sum + unit.strength, 0) / 1000;
    if (
      reach < ultimatum.minRatio * Math.max(standing, 0.5) ||
      strengthOf(view, faction) < 0.5 * strengthOf(view, holder)
    )
      continue;
    if (
      diplomacyOf(view.state).pacts?.some((pact) => pact.members.includes(faction) && pact.members.includes(holder)) ===
      true
    )
      continue;
    const orders = attached.slice(0, diplomacy.limits.maxAttachedOrders);
    // What it asks: passage through the neighbouring ground it holds, else a payment within the neighbour's gift cap.
    const asks: Clause[] = [{ from: holder, to: faction, type: "passage" }];
    const resourceId = diplomacy.trade.resourceId;
    for (const amount of [2, 4, 6, 10]) asks.push({ amount, from: holder, resourceId, to: faction, type: "transfer" });
    for (const ask of asks) {
      const body: DraftBody = {
        clauses: [ask],
        lifetime: 2,
        parties: [faction, holder],
        ultimatum: { orders, threat: target }
      };
      if (checkDraftBody(scenario, board, faction, body, new Set()) !== undefined) continue;
      const answer = answerUltimatum({ ...view, self: holder }, holder, { ...body, author: faction });
      // It must be worth doing whichever way the answer goes: it would sign, and the demand is worth having.
      const mine = scoreTreaty(view, faction, body);
      if (answer.sign === "sign" && mine.score >= 0) return { body, score: mine.score };
    }
  }
  return undefined;
}
