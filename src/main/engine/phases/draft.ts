import type { PendingBattle } from "../d20/battle";
import type { PendingStory } from "../d20/story";
import { withoutRoles } from "../d20/roles";
import type { Armies } from "../board";
import type { BattleDice, RollStreams } from "../dice";
import type { FrontResolution } from "../d20/front";
import type { MeetingResolution } from "../d20/meeting";
import type { Settled } from "../retreat";
import type {
  GameState,
  InvalidOrderOutcome,
  MoveOrder,
  Order,
  PlayerSubmission,
  RecoveredOutcome,
  RejectedOrderOutcome,
  Scenario,
  SubTerritoryChange,
  SystemOutcome,
  TerritoryId,
  UnitId,
  VictoryProgress,
  VictoryResult
} from "../types";

/** What a turn is resolved from. Never changes while the turn resolves. */
export interface TurnInput {
  /** Each battle's own seeded stream; tests may load the dice. */
  readonly dice: BattleDice;
  readonly scenario: Scenario;
  /** The start-of-turn state; orders validate against it. */
  readonly start: GameState;
  /** The seeded streams of the other roll kinds (weather, raid, general death). */
  readonly streams: RollStreams;
  readonly submissions: readonly PlayerSubmission[];
}

/** Step 1's sorting of the submitted orders. */
export interface RevealedOrders {
  /** Valid moves that are not reinforcements. */
  readonly advances: readonly MoveOrder[];
  readonly invalid: readonly InvalidOrderOutcome[];
  /** Each validly moving unit's origin. */
  readonly origins: ReadonlyMap<UnitId, TerritoryId>;
  readonly reinforcements: readonly MoveOrder[];
  readonly rejected: readonly RejectedOrderOutcome[];
  readonly valid: readonly MoveOrder[];
}

/**
 * The game state the rule areas keep: everything but the board (units, control,
 * fortification) and the turn number, which the draft holds apart.
 */
export type AreaState = Omit<GameState, "cityControl" | "control" | "fortification" | "turnNumber" | "units">;

/**
 * A turn being resolved: each phase takes the draft and returns the next one.
 * Fields a phase has not reached yet hold their empty or start-of-turn values.
 */
export interface TurnDraft {
  /** The rest of the game state, as the rule areas have updated it. */
  readonly areaState: AreaState;
  /** Units where they stand now, with their men, morale and fatigue. */
  readonly armies: Armies;
  readonly control: Pick<GameState, "cityControl" | "control">;
  /** Outcomes of the turn, in the order phases add them. */
  readonly events: readonly SystemOutcome[];
  readonly fortification: GameState["fortification"];
  /** Step 5's territory battles, arrivals and departures. */
  readonly front: FrontResolution;
  readonly input: TurnInput;
  /** Step 4's meeting battles. */
  readonly meetings: MeetingResolution;
  readonly orders: RevealedOrders;
  readonly recovered: readonly RecoveredOutcome[];
  /** Each area's turn-only data (`TurnScratch`). */
  readonly scratch: TurnScratch;
  /** Returns, retreats and surrenders settled by steps 6 and 7. */
  readonly settled: readonly Settled[];
  /** Step 7's standing battles. */
  readonly standing: readonly PendingBattle[];
  /** Step 7's battles with several sides, to be told in the report. */
  readonly standingStories: readonly PendingStory[];
  readonly subTerritoryChanges: readonly SubTerritoryChange[];
  readonly victory: { readonly progress: readonly VictoryProgress[]; readonly result?: VictoryResult };
}

/**
 * Turn-only data a module passes between its own parts (bombers assigned at step 2 and read at
 * step 5, a move's rail and sea legs). Each area declares its own key in its module file by
 * declaration merging, `declare module "../phases/draft" { interface TurnScratch { ... } }`, so
 * no slice edits this file. The draft starts with no keys set.
 */
// eslint-disable-next-line @typescript-eslint/no-empty-object-type -- filled by declaration merging in engine/modules/<area>.ts
export interface TurnScratch {}

/** One step of the turn, or one module's part of it. */
export type Phase = (draft: TurnDraft) => TurnDraft;

export function startDraft(input: TurnInput): TurnDraft {
  const { start } = input;
  const { cityControl, control, fortification, units } = start;
  const { generals, raidCuts, raised, reveals, subTerritories, training, treasuries } = start;
  const areaState: AreaState = {
    ...(start.manifest === undefined ? {} : { manifest: start.manifest }),
    generals,
    raidCuts,
    raised,
    reveals,
    subTerritories,
    training,
    treasuries,
    ...(start.diplomacy === undefined ? {} : { diplomacy: start.diplomacy }),
    ...(start.carry === undefined ? {} : { carry: start.carry }),
    ...(start.builtLinks === undefined ? {} : { builtLinks: start.builtLinks }),
    ...(start.standingRoles === undefined ? {} : { standingRoles: start.standingRoles }),
    ...(start.weather === undefined ? {} : { weather: start.weather })
  };
  return {
    armies: units,
    control: { cityControl, control },
    events: [],
    fortification,
    front: { armies: units, arrivals: [], battles: [], crises: [], leaving: [], stories: [] },
    input,
    meetings: { armies: units, battles: [], bounced: [], continuing: [] },
    orders: { advances: [], invalid: [], origins: new Map(), reinforcements: [], rejected: [], valid: [] },
    recovered: [],
    scratch: {},
    settled: [],
    standing: [],
    standingStories: [],
    subTerritoryChanges: [],
    areaState,
    victory: { progress: [] }
  };
}

/** The state the draft has reached. After the last phase it is the turn's final state. */
export function draftState(draft: TurnDraft): GameState {
  // The roles are the areas' own, so roles cleared this turn do not come back from the start.
  return {
    ...withoutRoles(draft.input.start),
    ...draft.areaState,
    ...draft.control,
    fortification: draft.fortification,
    units: draft.armies
  };
}

/** Orders of one kind that passed step 1's validation (failed ones are in `orders.rejected`). */
export function validOrdersOf<Kind extends Order["kind"]>(
  draft: TurnDraft,
  kind: Kind
): readonly Extract<Order, { kind: Kind }>[] {
  const rejected = new Set<Order>(draft.orders.rejected.map((outcome) => outcome.order));
  return draft.input.submissions
    .flatMap((submission) => submission.orders)
    .filter((order): order is Extract<Order, { kind: Kind }> => order.kind === kind && !rejected.has(order));
}
