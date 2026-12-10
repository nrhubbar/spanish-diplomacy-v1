import { initialGameState } from "../../../main/engine/resolution";
import type {
  Clause,
  DraftBody,
  FactionId,
  GameState,
  ResourceId,
  Scenario,
  ScenarioId,
  TerritoryId
} from "../../../main/engine/types";
import { treatyViewFor } from "../../../main/ai/diplomacy/facts";
import { shippedRegistry } from "../../support/support";

export const spainScenario = (): Scenario => shippedRegistry().require("spanish-civil-war-1936" as ScenarioId).scenario;
export const europeScenario = (): Scenario => shippedRegistry().require("third-coalition-1805" as ScenarioId).scenario;

export const f = (id: string): FactionId => id as FactionId;
export const funds = "funds" as ResourceId;
export const manpower = "manpower" as ResourceId;

/**
 * The scenario's first turn without its starting wars and treaties. The computer player's
 * unit tests were written on a board at peace, and each sets up the wars and pacts it reads; the
 * shipped start is tested in `startWars.test.ts` and `diplomacy/start.test.ts`.
 */
export const board = (scenario: Scenario): GameState => initialGameState(withoutStart(scenario));

/** The scenario without its starting wars and treaties. */
export const withoutStart = (scenario: Scenario): Scenario =>
  scenario.diplomacy === undefined ? scenario : { ...scenario, diplomacy: omitKey(scenario.diplomacy, "start") };
export const viewOf = (scenario: Scenario, state: GameState, id: FactionId) => treatyViewFor(scenario, state, id);

export const transfer = (from: FactionId, to: FactionId, amount: number, resourceId: ResourceId = funds): Clause => ({
  amount,
  from,
  resourceId,
  to,
  type: "transfer"
});
export const body = (parties: readonly FactionId[], clauses: readonly Clause[], lifetime = 4): DraftBody => ({
  clauses,
  lifetime,
  parties
});
export const withTrust = (state: GameState, values: Readonly<Record<string, number>>): GameState => ({
  ...state,
  diplomacy: {
    drafts: [],
    next: {},
    treaties: [],
    ...state.diplomacy,
    trust: { entries: [], values: { ...state.diplomacy?.trust?.values, ...values } }
  }
});

/** A scenario with no diplomacy at all: no `diplomacy` block and no computer player treaty data. */
export function withoutDiplomacy(scenario: Scenario): Scenario {
  return { ...omitKey(scenario, "diplomacy"), ai: omitKey(scenario.ai, "diplomacy") };
}

/** A record without one of its fields. */
export const omitKey = <Record extends object, Key extends keyof Record>(record: Record, key: Key): Omit<Record, Key> =>
  Object.fromEntries(Object.entries(record).filter(([name]) => name !== key)) as Omit<Record, Key>;

/** The scenario without the computer players' treaty data: the engine's diplomacy stays, and they mark by the plain stand-in rule. */
export const withoutAiDiplomacy = (scenario: Scenario): Scenario => ({
  ...scenario,
  ai: omitKey(scenario.ai, "diplomacy")
});

export const territoryId = (id: string): TerritoryId => id as TerritoryId;

/** The state with a territory held whole by a side (control and every part). */
export function giveGround(scenario: Scenario, state: GameState, ids: readonly string[], to: FactionId): GameState {
  const control = { ...state.control };
  const subTerritories = { ...state.subTerritories };
  for (const id of ids) {
    control[territoryId(id)] = { factionId: to, kind: "controlled" } as never;
    for (const sub of scenario.index.subTerritoriesByTerritory.get(territoryId(id)) ?? []) {
      const site = subTerritories[sub.id];
      if (site !== undefined) subTerritories[sub.id] = { ...site, holder: to };
    }
  }
  return { ...state, control, subTerritories };
}

/** A pact in force between sides, with its treaty (signed on turn 0). */
export function withPact(
  state: GameState,
  members: readonly FactionId[],
  type: "coalition" | "defensive" | "non-aggression" = "non-aggression",
  id = "p1"
): GameState {
  const clauses: Clause[] = [{ members, ...(type === "non-aggression" ? {} : { pact: type }), type: "non-aggression" }];
  const diplomacy = state.diplomacy ?? { drafts: [], next: {}, treaties: [] };
  return {
    ...state,
    diplomacy: {
      ...diplomacy,
      pacts: [...(diplomacy.pacts ?? []), { endTurn: 20, id, members, signedTurn: 0, treatyId: `${id}-t`, type }],
      treaties: [
        ...diplomacy.treaties,
        { author: members[0] as FactionId, clauses, endTurn: 20, id: `${id}-t`, parties: members, signedTurn: 0 }
      ]
    }
  };
}

/** The board with one side's Funds set. */
export const treasury = (state: GameState, side: FactionId, amount: number): GameState => ({
  ...state,
  treasuries: { ...state.treasuries, [side]: { ...state.treasuries[side], funds: amount } }
});

/** The scenario with its computer player data changed. */
export function withRules(
  scenario: Scenario,
  change: (rules: NonNullable<Scenario["ai"]["diplomacy"]>) => NonNullable<Scenario["ai"]["diplomacy"]>
): Scenario {
  const rules = scenario.ai.diplomacy;
  if (rules === undefined) throw new Error("no rules");
  return { ...scenario, ai: { ...scenario.ai, diplomacy: change(rules) } };
}

/** The scenario with one faction's motives changed. */
export function withMotives(
  scenario: Scenario,
  id: FactionId,
  change: (
    motives: NonNullable<Scenario["ai"]["diplomacy"]>["factions"][FactionId]
  ) => NonNullable<Scenario["ai"]["diplomacy"]>["factions"][FactionId]
): Scenario {
  return withRules(scenario, (rules) => ({
    ...rules,
    factions: { ...rules.factions, [id]: change(rules.factions[id] as never) }
  }));
}
