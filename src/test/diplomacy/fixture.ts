import { createDraft, markDraft } from "../../main/engine/diplomacy/drafts";
import { diplomacyOf, withDiplomacy } from "../../main/engine/diplomacy/state";
import { initialGameState, resolveTurn } from "../../main/engine/resolution";
import { entropyRolls } from "../../main/engine/rolls";
import { trustOf } from "../../main/engine/diplomacy/trust";
import { validateOrder } from "../../main/engine/validation";
import type {
  Breach,
  MoveOrder,
  Order,
  PactRecord,
  Treaty,
  Clause,
  DiplomacyRules,
  DraftBody,
  FactionId,
  GameState,
  Mark,
  PlayerSubmission,
  ResourceId,
  Scenario,
  TerritoryId,
  TurnResolutionResult
} from "../../main/engine/types";
import { seededEntropy } from "../../sim/entropy";
import { faction, spain, spainWithAir, territory, tiny } from "../support/support";

/** The fixture `diplomacy` block: every clause allowed, small limits so the tests reach them. */
export const rules: DiplomacyRules = {
  clauses: [
    "transfer",
    "hand-ground",
    "give-item",
    "passage",
    "trade-agreement",
    "subsidy",
    "non-aggression",
    "joint-attack",
    "act-for-me",
    "leave-pact",
    "open-books"
  ],
  crisisTurns: 1,
  giftCap: { turnsOfIncome: 1 },
  limits: {
    maxAmount: 100,
    maxAttachedOrders: 3,
    maxClauses: 4,
    maxPacts: 3,
    maxUltimatums: 2,
    maxDraftBytes: 2000,
    maxDraftsNamingSide: 4,
    maxLifetime: 5,
    maxOpenDrafts: 2,
    maxParties: 3,
    maxPassageTerritories: 2,
    maxTreatiesPerSide: 2,
    maxTreatyBytes: 6000
  },
  trade: { link: "border-or-port", maxPerFaction: 1, percent: 50, resourceId: "funds" as ResourceId },
  trust: {
    base: 50,
    broke: { others: 15, victim: 40 },
    carriedOut: 10,
    defenceTurns: 2,
    drift: 1,
    keepEntries: 60,
    kept: { amount: 2, cap: 90 },
    notice: 5,
    noticeTurns: 1,
    rivals: [],
    start: [],
    ultimatum: 10,
    wary: 20
  }
};

export const [republic, north, south] = [faction("republic"), faction("north"), faction("south")];
export const funds = "funds" as ResourceId;
export const manpower = "manpower" as ResourceId;

/** Spain, ground forces only, with the fixture rules. */
export function world(extra: Partial<DiplomacyRules> = {}): Scenario {
  return withoutAiDiplomacy({ ...spain(), diplomacy: { ...rules, ...extra } });
}

/** A scenario without the computer players' treaty data: they mark by the plain stand-in rule (`ai/treatyMark.ts`), which the engine tests rely on. */
export function withoutAiDiplomacy(scenario: Scenario): Scenario {
  return {
    ...scenario,
    ai: Object.fromEntries(Object.entries(scenario.ai).filter(([name]) => name !== "diplomacy")) as Scenario["ai"]
  };
}

/** Spain with aircraft, for raids. */
export function airWorld(): Scenario {
  return withoutAiDiplomacy({ ...spainWithAir(), diplomacy: rules });
}

/** The tiny front (no economy, no sub-territories), for ground handed over whole. */
export function tinyWorld(): Scenario {
  return withoutAiDiplomacy({
    ...tiny(),
    diplomacy: { ...rules, clauses: ["hand-ground", "non-aggression"], trade: { ...rules.trade } }
  });
}

export const start = (scenario: Scenario): GameState => initialGameState(scenario);

export const transfer = (
  from: FactionId,
  to: FactionId,
  amount: number,
  resourceId: ResourceId = funds,
  secret?: true
): Clause => ({ amount, from, resourceId, ...(secret === undefined ? {} : { secret }), to, type: "transfer" });

export const body = (
  parties: readonly FactionId[],
  clauses: readonly Clause[],
  lifetime = 2,
  extra: Partial<DraftBody> = {}
): DraftBody => ({ clauses, lifetime, parties, ...extra });

/** A draft made, failing the test when refused. */
export function drafted(
  scenario: Scenario,
  state: GameState,
  sender: FactionId,
  draftBody: DraftBody
): { readonly id: string; readonly state: GameState } {
  const result = createDraft(scenario, state, sender, draftBody);
  if (!result.ok) throw new Error(`Refused: ${JSON.stringify(result.refusal)}`);
  return { id: result.draftId, state: result.state };
}

/** Every named party marks the draft as given (a missing entry leaves it unmarked). */
export function marked(
  state: GameState,
  draftId: string,
  given: Readonly<Partial<Record<FactionId, Mark>>>
): GameState {
  let board = state;
  for (const [id, mark] of Object.entries(given) as [FactionId, Mark][]) {
    const revision = diplomacyOf(board).drafts.find((entry) => entry.id === draftId)?.revision ?? 1;
    const result = markDraft(board, id, draftId, mark, revision);
    if (!result.ok) throw new Error(`Refused: ${JSON.stringify(result.refusal)}`);
    board = result.state;
  }
  return board;
}

/** A drafted and fully signed treaty, ready to reveal. */
export function signed(scenario: Scenario, state: GameState, author: FactionId, draftBody: DraftBody): GameState {
  const { id, state: board } = drafted(scenario, state, author, draftBody);
  return marked(board, id, Object.fromEntries(draftBody.parties.map((party) => [party, "signed"])));
}

export const rollsFor = (seed: number): ReturnType<typeof entropyRolls> => entropyRolls(seededEntropy(seed)());

export function turn(
  scenario: Scenario,
  state: GameState,
  orders: readonly PlayerSubmission[] = [],
  seed = 1
): TurnResolutionResult {
  return resolveTurn(scenario, state, orders, rollsFor(seed));
}

/** The treaty in force with the given clause type, from a result's final state. */
export const treaties = (result: TurnResolutionResult) => diplomacyOf(result.finalState).treaties;
export const treasuryOf = (state: GameState, factionId: FactionId, resourceId: ResourceId = funds): number =>
  state.treasuries[factionId]?.[resourceId] ?? 0;
export const outcomeKinds = (result: TurnResolutionResult): readonly string[] =>
  result.outcomes.map((outcome) => outcome.kind);
export const withTreasury = (
  state: GameState,
  factionId: FactionId,
  amounts: Partial<Record<string, number>>
): GameState => ({
  ...state,
  treasuries: { ...state.treasuries, [factionId]: { ...state.treasuries[factionId], ...amounts } }
});
export { diplomacyOf, territory, withDiplomacy };
export type { TerritoryId };

/** A pact in force, as the state keeps it. */
export const pactOf = (id: string, members: readonly FactionId[], extra: Partial<PactRecord> = {}): PactRecord => ({
  endTurn: 9,
  id,
  members,
  signedTurn: 0,
  treatyId: "t0",
  type: "non-aggression",
  ...extra
});

/** A board with pacts and treaties already in force (signed on turn 0, so they bind from turn 1). */
export function inForce(
  scenario: Scenario,
  extra: { readonly pacts?: readonly PactRecord[]; readonly treaties?: readonly Treaty[] } = {},
  base: GameState = start(scenario)
): GameState {
  return withDiplomacy(base, {
    drafts: [],
    next: {},
    ...(extra.pacts === undefined ? {} : { pacts: extra.pacts }),
    treaties: extra.treaties ?? []
  });
}

export const treatyOf = (
  id: string,
  parties: readonly FactionId[],
  clauses: readonly Clause[],
  extra: Partial<Treaty> = {}
): Treaty => ({ author: parties[0] as FactionId, clauses, endTurn: 9, id, parties, signedTurn: 0, ...extra });

/** Every legal single move of a faction into ground another side holds whole: its attacks. */
export function attacksOn(
  scenario: Scenario,
  state: GameState,
  attacker: FactionId,
  victim: FactionId
): readonly MoveOrder[] {
  const found: MoveOrder[] = [];
  for (const unit of Object.values(state.units).filter((candidate) => candidate.factionId === attacker)) {
    for (const place of scenario.territories) {
      const control = state.control[place.id];
      if (control?.kind !== "controlled" || control.factionId !== victim) continue;
      const order: MoveOrder = {
        factionId: attacker,
        from: unit.territoryId,
        kind: "move",
        to: place.id,
        unitId: unit.id
      };
      if (validateOrder(scenario, state, order).ok) found.push(order);
    }
  }
  return found;
}

export const submit = (factionId: FactionId, orders: readonly Order[]): PlayerSubmission => ({ factionId, orders });
export const brokenIn = (result: TurnResolutionResult): readonly Breach[] =>
  result.outcomes.flatMap((outcome) => (outcome.kind === "promise-broken" ? [outcome.breach] : []));
export const ledgerOf = (state: GameState) => diplomacyOf(state).trust;
export const trustNow = (state: GameState, truster: FactionId, trusted: FactionId): number =>
  trustOf(rules.trust, diplomacyOf(state), truster, trusted);

/** Every legal move of a faction into one territory, whoever holds it. */
export function movesInto(
  scenario: Scenario,
  state: GameState,
  factionId: FactionId,
  to: TerritoryId
): readonly MoveOrder[] {
  return Object.values(state.units)
    .filter((unit) => unit.factionId === factionId && unit.territoryId !== to)
    .map((unit): MoveOrder => ({ factionId, from: unit.territoryId, kind: "move", to, unitId: unit.id }))
    .filter((order) => validateOrder(scenario, state, order).ok);
}
