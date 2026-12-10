import { subTerritoriesOf } from "../lookup";
import { onGroundBoard } from "../units/lookup";
import { removeArmies } from "../board";
import { classifyMoves, partitionOrders } from "../orders";
import type {
  Breach,
  FactionId,
  GameState,
  Intent,
  MoveOrder,
  Order,
  Owed,
  PactRecord,
  Scenario,
  SubTerritoryId,
  TerritoryId
} from "../types";
import { diplomacyOf, opaque } from "./state";

/**
 * Breach detection. A promise is broken by what a side did on the turn, read from the
 * orders that were valid at reveal, and not from what it meant:
 * - an attack is a valid advance into ground another side holds or stands on, or a valid raid on
 *   another side's site. A move refused at reveal is no attack; a move that bounced still was one
 *   (the army went); a move held back before it left (its route was too long) is not, where the
 *   resolver can tell (`held`);
 * - a promise to attack is kept only by such an advance into the named ground.
 * `judge` is the one reading, used by the income step and by `wouldBreach`, so the warning before
 * an order and the report after it cannot disagree.
 */

/** What the sides did this turn that a promise can be about. */
export interface Acts {
  readonly advances: readonly MoveOrder[];
  readonly raids: readonly { readonly factionId: FactionId; readonly subTerritoryId: SubTerritoryId }[];
}

/** A promise carried out: `to`'s trust in `from` rises. */
export interface CarriedOut {
  readonly from: FactionId;
  readonly ref: string;
  readonly secret?: true;
  readonly to: FactionId;
}

export interface Verdict {
  readonly breaches: readonly Breach[];
  readonly carriedOut: readonly CarriedOut[];
  /** The defensive pacts' debts after this turn, by pact. */
  readonly owed: ReadonlyMap<string, readonly Owed[]>;
}

/** The acts of some orders, by the same sorting the reveal step does (`partitionOrders`, `classifyMoves`); kept per board and orders. */
export function actsFromOrders(scenario: Scenario, state: GameState, orders: readonly Order[]): Acts {
  const known = sortedActs.get(state) ?? new Map<string, Acts>();
  sortedActs.set(state, known);
  const key = JSON.stringify(orders);
  const cached = known.get(key);
  if (cached !== undefined) return cached;
  const acts = sortActs(scenario, state, orders);
  if (known.size >= 64) known.clear();
  known.set(key, acts);
  return acts;
}

function sortActs(scenario: Scenario, state: GameState, orders: readonly Order[]): Acts {
  const { invalid, rejected, valid } = partitionOrders(scenario, state, orders);
  const { advances } = classifyMoves(
    scenario,
    state,
    removeArmies(
      state.units,
      invalid.map((outcome) => outcome.order.unitId)
    ),
    valid
  );
  const refused = new Set<Order>(rejected.map((outcome) => outcome.order));
  const raids = orders.flatMap((order) =>
    order.kind === "air-mission" && order.mission.kind === "raid" && !refused.has(order)
      ? [{ factionId: order.factionId, subTerritoryId: order.mission.subTerritoryId }]
      : []
  );
  return { advances, raids };
}

/** What was worked out for one board, kept while the board stands: the screen asks about the same board on every edit. */
const grounds = new WeakMap<GameState, Map<TerritoryId, ReadonlySet<FactionId>>>();
const sortedActs = new WeakMap<GameState, Map<string, Acts>>();

/** Every side standing on or holding any of a territory, at the start of the turn. */
export function groundFactions(scenario: Scenario, state: GameState, territoryId: TerritoryId): ReadonlySet<FactionId> {
  const known = grounds.get(state) ?? new Map<TerritoryId, ReadonlySet<FactionId>>();
  grounds.set(state, known);
  const cached = known.get(territoryId);
  if (cached !== undefined) return cached;
  const found = groundOf(scenario, state, territoryId);
  known.set(territoryId, found);
  return found;
}

function groundOf(scenario: Scenario, state: GameState, territoryId: TerritoryId): ReadonlySet<FactionId> {
  const control = state.control[territoryId];
  const found = new Set<FactionId>(
    control === undefined ? [] : control.kind === "controlled" ? [control.factionId] : control.factionIds
  );
  for (const sub of subTerritoriesOf(scenario, territoryId)) {
    const holder = state.subTerritories[sub.id]?.holder;
    if (holder !== undefined) found.add(holder);
  }
  for (const unit of Object.values(state.units))
    if (unit.territoryId === territoryId && onGroundBoard(scenario, state.raised, unit.id)) found.add(unit.factionId);
  return found;
}

interface Hit {
  readonly against: FactionId;
  readonly by: FactionId;
  readonly kind: "attacked" | "raided";
  readonly territoryId: TerritoryId;
}

function hitsOf(scenario: Scenario, state: GameState, acts: Acts): readonly Hit[] {
  const hits = new Map<string, Hit>();
  const put = (hit: Hit): void => void hits.set(`${hit.by}|${hit.against}|${hit.kind}`, hit);
  for (const order of acts.advances)
    for (const against of groundFactions(scenario, state, order.to))
      if (against !== order.factionId) put({ against, by: order.factionId, kind: "attacked", territoryId: order.to });
  for (const raid of acts.raids) {
    const against = state.subTerritories[raid.subTerritoryId]?.holder;
    // Planned raids are judged before they are validated, so the target may be unknown.
    const territoryId = scenario.index.subTerritories.get(raid.subTerritoryId)?.territoryId;
    if (against !== undefined && against !== raid.factionId && territoryId !== undefined)
      put({ against, by: raid.factionId, kind: "raided", territoryId });
  }
  return [...hits.values()];
}

/** A defensive pact keeps at most this many debts at once (the rest of an onslaught is not tracked), so its record stays small. */
export const maxDebts = 4;

const activePact = (pact: PactRecord, turn: number): boolean => pact.signedTurn < turn && turn <= pact.endTurn;
const secretOf = (flag: true | undefined): { readonly secret?: true } => (flag === true ? { secret: true } : {});

/** Pact terms read against the turn's acts. `state` is the start-of-turn board with the diplomacy in force. */
export function judge(scenario: Scenario, state: GameState, acts: Acts): Verdict {
  const rules = scenario.diplomacy;
  const diplomacy = diplomacyOf(state);
  const turn = state.turnNumber;
  const breaches: Breach[] = [];
  const carriedOut: CarriedOut[] = [];
  const owed = new Map<string, readonly Owed[]>();
  if (rules === undefined) return { breaches, carriedOut, owed };
  const hits = hitsOf(scenario, state, acts);
  const pacts = (diplomacy.pacts ?? []).filter((pact) => activePact(pact, turn));
  for (const pact of pacts) {
    const { members } = pact;
    if (pact.type === "coalition" || pact.type === "non-aggression") {
      for (const by of members) {
        for (const kind of ["attacked", "raided"] as const) {
          const mine = hits.filter((hit) => hit.by === by && hit.kind === kind && members.includes(hit.against));
          if (mine.length > 0)
            breaches.push({
              against: mine.map((hit) => hit.against),
              breaker: by,
              kind,
              ref: pact.id,
              ...secretOf(pact.secret),
              ...(mine[0] === undefined ? {} : { territoryId: mine[0].territoryId }),
              turn
            });
        }
      }
    } else if (pact.type === "aggression" && pact.target?.turn === turn) {
      for (const by of members) {
        const others = members.filter((id) => id !== by);
        if (acts.advances.some((order) => order.factionId === by && order.to === pact.target?.territoryId))
          others.forEach((to) => carriedOut.push({ from: by, ref: pact.id, ...secretOf(pact.secret), to }));
        else
          breaches.push({
            against: others,
            breaker: by,
            kind: "joint-attack-missed",
            ref: pact.id,
            ...secretOf(pact.secret),
            territoryId: pact.target.territoryId,
            turn
          });
      }
    } else if (pact.type === "defensive") {
      const debts: Owed[] = [...(pact.owed ?? [])];
      for (const hit of hits) {
        if (members.includes(hit.by) || !members.includes(hit.against)) continue;
        for (const by of members)
          if (
            by !== hit.against &&
            debts.length < maxDebts &&
            !debts.some((debt) => debt.by === by && debt.vs === hit.by && debt.for === hit.against)
          )
            debts.push({ by, due: turn + rules.trust.defenceTurns, for: hit.against, vs: hit.by });
      }
      const remaining: Owed[] = [];
      for (const debt of debts) {
        // A member whose notice has run its turns has left: it owes nothing, and a debt does not outlive its notice.
        if (
          pact.notices?.some((notice) => notice.by === debt.by && notice.turn + rules.trust.noticeTurns <= turn) ===
          true
        )
          continue;
        if (
          acts.advances.some(
            (order) => order.factionId === debt.by && groundFactions(scenario, state, order.to).has(debt.vs)
          )
        )
          carriedOut.push({ from: debt.by, ref: pact.id, ...secretOf(pact.secret), to: debt.for });
        else if (debt.due <= turn)
          breaches.push({
            against: [debt.for],
            breaker: debt.by,
            kind: "defence-missed",
            ref: pact.id,
            ...secretOf(pact.secret),
            turn
          });
        else remaining.push(debt);
      }
      owed.set(pact.id, remaining);
    }
  }
  // Military Access lets the grantee stand in the ground as a guest, so a move that ends there breaks nothing.
  return { breaches, carriedOut, owed };
}

/** The breaches a queued intent carries: leaving a pact at once, or revoking passage, without notice. */
export function intentBreaches(state: GameState, intent: Intent): readonly Breach[] {
  if (intent.how !== "now") return [];
  const diplomacy = diplomacyOf(state);
  const pact = diplomacy.pacts?.find(
    (candidate) => candidate.id === intent.id && candidate.members.includes(intent.by)
  );
  if (pact !== undefined)
    return [
      {
        against: pact.members.filter((id) => id !== intent.by),
        breaker: intent.by,
        kind: "left-without-notice",
        ref: pact.id,
        ...secretOf(pact.secret),
        turn: state.turnNumber
      }
    ];
  const treaty = diplomacy.treaties.find((candidate) => candidate.id === intent.id);
  const grantees = [
    ...new Set(
      (treaty?.clauses ?? []).flatMap((clause) =>
        clause.type === "passage" && clause.from === intent.by ? [clause.to] : []
      )
    )
  ];
  return treaty === undefined || grantees.length === 0
    ? []
    : [
        {
          against: grantees,
          breaker: intent.by,
          kind: "passage-revoked",
          ref: opaque(diplomacy.salt, treaty.id),
          ...secretOf(treaty.clauses.every((clause) => clause.secret === true) ? true : undefined),
          turn: state.turnNumber
        }
      ];
}

/**
 * The promises a side's orders would break, before they are sent (the screen warns, and the
 * computer player weighs it). `state` is the board being planned on. It reads what the income
 * step reads: the same acts of the same orders, and the intents the side has queued. Money
 * promises are not judged here (a subsidy fails when the treasury cannot meet it, which the
 * treaty screen shows), and neither is a move that is held back on the way.
 */
export function wouldBreach(
  state: GameState,
  scenario: Scenario,
  factionId: FactionId,
  orders: readonly Order[]
): readonly Breach[] {
  if (scenario.diplomacy === undefined) return [];
  const mine = orders.filter((order) => order.factionId === factionId);
  const verdict = judge(scenario, state, actsFromOrders(scenario, state, mine));
  const queued = (diplomacyOf(state).intents ?? [])
    .filter((intent) => intent.by === factionId)
    .flatMap((intent) => intentBreaches(state, intent));
  return [...verdict.breaches.filter((breach) => breach.breaker === factionId), ...queued];
}

/** What queueing an intent would break, for the warning before it is sent. */
export function wouldBreachIntent(
  state: GameState,
  factionId: FactionId,
  intent: Omit<Intent, "by">
): readonly Breach[] {
  return intentBreaches(state, { ...intent, by: factionId });
}
