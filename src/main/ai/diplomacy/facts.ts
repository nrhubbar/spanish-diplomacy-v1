import { onGroundBoard } from "../../engine/units/lookup";
import { incomeFor, subTerritoryYield, territoryIncome } from "../../engine/economy/income";
import { atWar, trustOf } from "../../engine/diplomacy/trust";
import { diplomacyOf } from "../../engine/diplomacy/state";
import { neighborsOf } from "../../engine/lookup";
import type {
  AiDiplomacyRules,
  AiMotives,
  FactionId,
  GameState,
  PactRecord,
  ResourceId,
  Scenario,
  SubTerritoryId,
  TerritoryId,
  UnitState
} from "../../engine/types";
import { victoryProgress, victoryThresholds } from "../../engine/victory";
import { viewFor } from "../../engine/visibility";
import { validateMoveOrder } from "../../engine/validation";
import { legalMoves } from "../orders/move";

/**
 * What a computer player can see when it weighs a treaty: the board it is shown (`viewFor`), the
 * trust ledger and pacts that are public, and its own motives. Nothing here reads another seat's
 * treasury, queues or secret clauses: the view has already left them out. Facts are worked out
 * once per board and kept while the board stands, so scoring many drafts on one board is cheap.
 */

/** The scenario and a faction's own view of the board: the whole of what a scorer is given. */
export interface TreatyView {
  readonly scenario: Scenario;
  /** Whose eyes: the faction's view of the board. */
  readonly self: FactionId;
  readonly state: GameState;
}

/** The rules a scenario gives the computer players, or undefined where it gives none. */
export const aiRulesOf = (scenario: Scenario): AiDiplomacyRules | undefined => scenario.ai.diplomacy;

const views = new WeakMap<GameState, Map<FactionId, TreatyView>>();

/** A faction's view of a board, made once. `scenario` must be the board's own. */
export function treatyViewFor(scenario: Scenario, board: GameState, self: FactionId): TreatyView {
  const known = views.get(board) ?? new Map<FactionId, TreatyView>();
  views.set(board, known);
  const cached = known.get(self);
  if (cached?.scenario === scenario) return cached;
  const made = { scenario, self, state: viewFor(scenario, board, self) };
  known.set(self, made);
  return made;
}

/** Motives that value nothing in particular: how another side's gain is read when its own motives are not known. */
export const neutralMotives: AiMotives = {
  fears: [],
  opposeLeader: 0,
  outlook: "",
  temperament: { breakThreshold: 0, candour: 0.5, deception: 0.5, margin: 0, promises: 1 },
  treasuryNeed: 0,
  wants: []
};

export const motivesOf = (scenario: Scenario, id: FactionId): AiMotives =>
  scenario.ai.diplomacy?.factions[id] ?? neutralMotives;

/** What a want is worth, in Funds: its listed value, or the objective default for an objective it does not list. */
export function wantOf(scenario: Scenario, motives: AiMotives, faction: FactionId, territoryId: TerritoryId): number {
  const listed = motives.wants.find((want) => want.territory === territoryId)?.value;
  if (listed !== undefined) return listed;
  const objective = scenario.index.factions.get(faction)?.objectiveTerritoryIds.includes(territoryId) === true;
  return objective ? (scenario.ai.diplomacy?.scorer.objectiveWant ?? 0) : 0;
}

/** How much a side fears another: its listed weight, else a small default. */
export const fearOf = (motives: AiMotives, other: FactionId): number =>
  motives.fears.find((fear) => fear.faction === other)?.weight ?? 0.15;

interface Facts {
  readonly borders: Map<string, boolean>;
  readonly grounds: Map<string, number>;
  readonly paid: Map<FactionId, Readonly<Record<string, number | undefined>>>;
  readonly exposures: Map<string, number>;
  /** Strength standing in each territory, by side (thousands of men). */
  readonly standing: Map<string, number>;
  readonly reach: Map<string, ReadonlySet<TerritoryId>>;
  readonly incomes: Map<FactionId, number>;
  readonly leader: { readonly factionId: FactionId; readonly lead: number } | undefined;
  readonly strengths: Map<FactionId, number>;
}

const known = new WeakMap<GameState, Facts>();

function factsOf(view: TreatyView): Facts {
  const cached = known.get(view.state);
  if (cached !== undefined) return cached;
  const made: Facts = {
    borders: new Map(),
    grounds: new Map(),
    paid: new Map(),
    exposures: new Map(),
    incomes: new Map(),
    leader: leaderOf(view),
    reach: new Map(),
    standing: standingOf(view),
    strengths: new Map()
  };
  known.set(view.state, made);
  return made;
}

/** The sum of every resource a bundle holds, each counted alike (as `territoryIncome` does). */
const total = (resources: Readonly<Record<string, number | undefined>>): number =>
  Object.values(resources).reduce<number>((sum, amount) => sum + (amount ?? 0), 0);

/** What a faction is paid a turn, by resource: public, read from the board, and kept for the board. */
function paidOf(view: TreatyView, factionId: FactionId): Readonly<Record<string, number | undefined>> {
  const facts = factsOf(view);
  const cached = facts.paid.get(factionId);
  if (cached !== undefined) return cached;
  const made = incomeFor(view.scenario, view.state, factionId).paid;
  facts.paid.set(factionId, made);
  return made;
}

/** A faction's income a turn, every resource counted alike. Public: it is read from the board. */
export function incomeOf(view: TreatyView, factionId: FactionId): number {
  return total(paidOf(view, factionId));
}

/** A faction's income a turn of one resource. Public, like the rest of the board. */
export const resourceIncome = (view: TreatyView, factionId: FactionId, resourceId: ResourceId): number =>
  paidOf(view, factionId)[resourceId] ?? 0;

/** What a faction's units that fight stand for, in thousands of men, everywhere. Public. */
export function strengthOf(view: TreatyView, factionId: FactionId): number {
  const facts = factsOf(view);
  const cached = facts.strengths.get(factionId);
  if (cached !== undefined) return cached;
  const made =
    Object.values(view.state.units)
      .filter((unit) => unit.factionId === factionId && onGroundBoard(view.scenario, view.state.raised, unit.id))
      .reduce((sum, unit) => sum + unit.strength, 0) / 1000;
  facts.strengths.set(factionId, made);
  return made;
}

/** The side that holds a territory whole, if one does. */
export function holderOfTerritory(view: TreatyView, territoryId: TerritoryId): FactionId | undefined {
  const control = view.state.control[territoryId];
  return control?.kind === "controlled" ? control.factionId : undefined;
}

/** What a territory, or one part of it, pays a turn to its holder. */
export function groundIncome(view: TreatyView, territoryId: TerritoryId, subTerritoryId?: SubTerritoryId): number {
  const facts = factsOf(view);
  const key = `${territoryId}|${subTerritoryId ?? ""}`;
  const cached = facts.grounds.get(key);
  if (cached !== undefined) return cached;
  const site = subTerritoryId === undefined ? undefined : view.state.subTerritories[subTerritoryId];
  const made =
    subTerritoryId === undefined
      ? territoryIncome(view.scenario, view.state, territoryId)
      : site === undefined
        ? 0
        : total(subTerritoryYield(view.scenario, site));
  facts.grounds.set(key, made);
  return made;
}

/** What each side's fighting units stand for in each territory, in thousands of men: worked out once a board. */
function standingOf(view: TreatyView): Map<string, number> {
  const found = new Map<string, number>();
  for (const unit of Object.values(view.state.units)) {
    if (!onGroundBoard(view.scenario, view.state.raised, unit.id)) continue;
    const key = `${unit.factionId}|${unit.territoryId}`;
    found.set(key, (found.get(key) ?? 0) + unit.strength / 1000);
  }
  return found;
}

/** What `factionId` has standing in a territory, in thousands of men. */
export const standing = (view: TreatyView, factionId: FactionId, territoryId: TerritoryId): number =>
  factsOf(view).standing.get(`${factionId}|${territoryId}`) ?? 0;

/** Whether a unit stands in or beside a territory (the only armies a draft counts on to march into it). */
export const nearTo = (view: TreatyView, unit: UnitState, territoryId: TerritoryId): boolean =>
  unit.territoryId === territoryId ||
  neighborsOf(view.scenario, territoryId).some((neighbor) => neighbor.territoryId === unit.territoryId);

/**
 * Where a unit may march now, kept for the board: the legal moves are costly to find and asked for
 * again and again. Only moves the game would accept count: under `allowance` an aircraft's raw
 * routes run no move rules, so its moves are checked (`validateMoveOrder`; one into ground without
 * an airfield is no reach). Ground units' routes, and every `single-step` move, are legal already.
 */
export function reachOf(view: TreatyView, unit: UnitState): ReadonlySet<TerritoryId> {
  const facts = factsOf(view);
  const cached = facts.reach.get(unit.id);
  if (cached !== undefined) return cached;
  const checked =
    view.scenario.rules.movement === "allowance" && !onGroundBoard(view.scenario, view.state.raised, unit.id);
  const made = new Set(
    legalMoves(view.scenario, view.state, unit)
      .filter((order) => !checked || validateMoveOrder(view.scenario, view.state, order).ok)
      .map((order) => order.to)
  );
  facts.reach.set(unit.id, made);
  return made;
}

/**
 * The income a turn that `attacker` could put at risk of `victim`: for each territory the victim
 * holds whole, its income times the share of strength the attacker has in or beside it against
 * the victim's own standing there. Read from the public board; it is what a promise not to attack
 * is worth to the victim, and what it costs the attacker to give up. `only` limits it to named ground.
 */
export function exposure(
  view: TreatyView,
  attacker: FactionId,
  victim: FactionId,
  only?: readonly TerritoryId[]
): number {
  const facts = factsOf(view);
  const key = `${attacker}>${victim}|${only?.join(",") ?? ""}`;
  const cached = facts.exposures.get(key);
  if (cached !== undefined) return cached;
  let found = 0;
  const territories = only ?? view.scenario.territories.map((territory) => territory.id);
  for (const territoryId of territories) {
    if (holderOfTerritory(view, territoryId) !== victim) continue;
    const reach = [
      territoryId,
      ...neighborsOf(view.scenario, territoryId).map((neighbor) => neighbor.territoryId)
    ].reduce((sum, near) => sum + standing(view, attacker, near), 0);
    if (reach === 0) continue;
    found += groundIncome(view, territoryId) * (reach / (reach + standing(view, victim, territoryId) + 1));
  }
  facts.exposures.set(key, found);
  return found;
}

/** Territories each side holds that count for victory, as `victoryProgress` counts them, and the lead of the front runner over second place as a share of the threshold. */
function leaderOf(view: TreatyView): Facts["leader"] {
  const progress = [...victoryProgress(view.scenario, view.state)].sort(
    (a, b) => b.territoriesControlled - a.territoriesControlled
  );
  const [first, second] = progress;
  if (first === undefined || second === undefined) return undefined;
  const { territories } = victoryThresholds(view.scenario);
  return {
    factionId: first.factionId,
    lead: (first.territoriesControlled - second.territoriesControlled) / Math.max(1, territories)
  };
}

/**
 * The leader brake for a faction: 0 when nobody is far ahead, up to its `opposeLeader` motive at
 * full strength. A faction never brakes on itself.
 */
export function leaderBrake(
  view: TreatyView,
  self: FactionId
): { readonly factionId: FactionId; readonly strength: number } | undefined {
  const rules = aiRulesOf(view.scenario);
  const leader = factsOf(view).leader;
  if (rules === undefined || leader === undefined || leader.factionId === self) return undefined;
  const { full, margin } = rules.leader;
  const strength =
    Math.min(1, Math.max(0, (leader.lead - margin) / Math.max(1e-9, full - margin))) *
    motivesOf(view.scenario, self).opposeLeader;
  return strength > 0 ? { factionId: leader.factionId, strength } : undefined;
}

/** How much `from` trusts `to`, now, from the public ledger. */
export function trustIn(view: TreatyView, from: FactionId, to: FactionId): number {
  const rules = view.scenario.diplomacy;
  return rules === undefined ? 50 : trustOf(rules.trust, diplomacyOf(view.state), from, to);
}

export const warBetween = (view: TreatyView, a: FactionId, b: FactionId): boolean =>
  atWar(diplomacyOf(view.state), a, b);

/** The ledger entries in which a side broke its word, in the public record the view holds. */
export function breaksBy(view: TreatyView, factionId: FactionId): number {
  return (diplomacyOf(view.state).trust?.entries ?? []).filter(
    (entry) => entry.kind === "broke" && entry.from === factionId
  ).length;
}

/** Whether two sides share a pact the view shows. */
export const pactedTogether = (view: TreatyView, a: FactionId, b: FactionId): boolean =>
  (diplomacyOf(view.state).pacts ?? []).some((pact) => pact.members.includes(a) && pact.members.includes(b));

/** Whether some ground one side holds whole lies beside ground the other holds whole: they can reach each other to help or to fight. */
export function bordering(view: TreatyView, a: FactionId, b: FactionId): boolean {
  const facts = factsOf(view);
  const key = `${a}|${b}`;
  const known = facts.borders.get(key);
  if (known !== undefined) return known;
  const found = bordersOn(view, a, b);
  facts.borders.set(key, found);
  return found;
}

const bordersOn = (view: TreatyView, a: FactionId, b: FactionId): boolean =>
  view.scenario.territories.some(
    (territory) =>
      holderOfTerritory(view, territory.id) === a &&
      neighborsOf(view.scenario, territory.id).some((near) => holderOfTerritory(view, near.territoryId) === b)
  );

/** The pact two sides share, as the view shows it (a faction's own secret pacts are in its own view). */
export const pactBetween = (view: TreatyView, a: FactionId, b: FactionId): PactRecord | undefined =>
  (diplomacyOf(view.state).pacts ?? []).find((pact) => pact.members.includes(a) && pact.members.includes(b));

/** Armies a side has that stand in or beside a territory and may march into it now: what a promise to attack there can count on. */
export function armiesThatReach(view: TreatyView, side: FactionId, territoryId: TerritoryId): number {
  return Object.values(view.state.units).filter(
    (unit) => unit.factionId === side && nearTo(view, unit, territoryId) && reachOf(view, unit).has(territoryId)
  ).length;
}

/** Armies a side has beside ground held by any of the others: what a duty to help them can count on. */
export function armiesBeside(view: TreatyView, side: FactionId, others: readonly FactionId[]): number {
  const ground = view.scenario.territories.filter((territory) =>
    others.some((other) => other !== side && holderOfTerritory(view, territory.id) === other)
  );
  return Object.values(view.state.units).filter(
    (unit) => unit.factionId === side && ground.some((territory) => nearTo(view, unit, territory.id))
  ).length;
}
