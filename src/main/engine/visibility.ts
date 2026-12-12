import { isSeaZone, requireSubTerritory, subTerritoriesOf } from "./lookup";
import { seaSight, seenAtSea } from "./sea/sight";
import { chatView } from "./chat/view";
import { assertNever } from "./exhaustive";
import { type AllFields, withoutUndefined } from "./objects";
import { diplomacyView, openBooksFor } from "./diplomacy/view";
import type {
  BuildProject,
  FactionId,
  FactionManifest,
  GameState,
  GeneralsState,
  ManifestState,
  Order,
  QueueItem,
  RaisedUnitDefinition,
  Scenario,
  SubTerritoryId,
  SubTerritoryState,
  TerritoryId,
  TrainingItem,
  TurnOutcome,
  UnitId,
  UnitState
} from "./types";

/**
 * The game state as one faction may see it. Other factions' treasuries, build queue
 * items and units in training are hidden, except where the viewer's recon reveals them this
 * turn: a revealed territory shows its holders' balances and its queues and training. The
 * viewer's own reveals stay; other factions' reveals are dropped. Everything on the board
 * (units, control, buildings, development) stays public, except at sea: units in a sea zone the
 * viewer does not see are left out (`sea/sight.ts`).
 * With no viewer (a report several local players share) only public information is left.
 */
export function viewFor(scenario: Scenario, state: GameState, viewer: FactionId | undefined): GameState {
  const reveals = activeReveals(state, viewer);
  const revealed = new Set<TerritoryId>(reveals.map((reveal) => reveal.territoryId));
  const territoryOf = (subTerritoryId: SubTerritoryId): TerritoryId | undefined =>
    requireSubTerritory(scenario, subTerritoryId).territoryId;
  // An open-books treaty shows the shown side's treasury, queues and units in training to its viewer.
  const books = new Set<FactionId>(openBooksFor(state, viewer));
  const visibleFactions = new Set<FactionId>([
    ...(viewer === undefined ? [] : [viewer]),
    ...books,
    ...[...revealed].flatMap((territoryId) => holdersOf(scenario, state, territoryId))
  ]);

  const subTerritories: Record<SubTerritoryId, SubTerritoryState> = {};
  for (const [id, site] of Object.entries(state.subTerritories) as [SubTerritoryId, SubTerritoryState][]) {
    const territoryId = territoryOf(id);
    const open = territoryId !== undefined && revealed.has(territoryId);
    subTerritories[id] = siteView(
      site,
      open ? site.queue : site.queue.filter((item) => item.factionId === viewer || books.has(item.factionId))
    );
  }
  const { carry } = state;
  const sight = seaSight(scenario, state, viewer);
  const hiddenAtSea = (unit: UnitState): boolean =>
    unit.factionId !== viewer && isSeaZone(scenario, unit.territoryId) && !sight.has(unit.territoryId);
  const visible: AllFields<GameState> = {
    builtLinks: state.builtLinks,
    // The carry is the viewer's own bookkeeping; nobody else's shows.
    carry:
      carry === undefined
        ? undefined
        : Object.fromEntries(Object.entries(carry).filter(([factionId]) => factionId === viewer)),
    casualties: state.casualties,
    chat: chatView(state.chat, viewer),
    cityControl: state.cityControl,
    control: state.control,
    diplomacy: diplomacyView(state.diplomacy, viewer),
    fortification: state.fortification,
    fought: state.fought,
    generals: Object.fromEntries(Object.entries(state.generals).map(([id, general]) => [id, generalsView(general)])),
    manifest: manifestView(state.manifest, viewer),
    raidCuts: state.raidCuts,
    raised: Object.fromEntries(Object.entries(state.raised).map(([id, definition]) => [id, raisedView(definition)])),
    reveals,
    standingRoles: state.standingRoles,
    subTerritories,
    training: state.training
      .filter((item) => item.factionId === viewer || books.has(item.factionId) || revealed.has(item.territoryId))
      .map(trainingView),
    treasuries: Object.fromEntries(
      Object.entries(state.treasuries).filter(([factionId]) => visibleFactions.has(factionId as FactionId))
    ),
    turnNumber: state.turnNumber,
    units: Object.fromEntries(
      (Object.entries(state.units) as [UnitId, UnitState][])
        .filter(([, unit]) => !hiddenAtSea(unit))
        .map(([id, unit]) => [id, unitView(unit)])
    ),
    weather: state.weather
  };
  return withoutUndefined<GameState>(visible);
}

/*
 * The pieces below are rebuilt field by field, never spread: a field added to one of them is
 * private until it is named here.
 */
function unitView(unit: UnitState): UnitState {
  return {
    ...(unit.cityId === undefined ? {} : { cityId: unit.cityId }),
    factionId: unit.factionId,
    fatigue: unit.fatigue,
    id: unit.id,
    morale: { demoralized: unit.morale.demoralized, quietTurns: unit.morale.quietTurns },
    strength: unit.strength,
    ...(unit.subTerritoryId === undefined ? {} : { subTerritoryId: unit.subTerritoryId }),
    territoryId: unit.territoryId
  };
}

/**
 * Manifesting is private by default: a seat sees its own tree whole (finished items, progress, its
 * slots) and, of every other faction, only the items it has finished and the contested items
 * taken. Slots and progress of a rival never leave the engine.
 */
function manifestView(manifest: ManifestState | undefined, viewer: FactionId | undefined): ManifestState | undefined {
  if (manifest === undefined) return undefined;
  // How a finished item came is the owner's: a treaty may be secret, so `traded` and `from` would tell of it.
  const doneView = (entry: FactionManifest, own: boolean): FactionManifest["done"] =>
    Object.fromEntries(
      Object.entries(entry.done).map(([id, done]) => [
        id,
        {
          ...(done.bypassed === undefined ? {} : { bypassed: done.bypassed }),
          count: done.count,
          ...(!own || done.from === undefined ? {} : { from: done.from }),
          ...(!own || done.traded === undefined ? {} : { traded: done.traded }),
          turn: done.turn
        }
      ])
    );
  const factions = Object.fromEntries(
    (Object.entries(manifest.factions) as [FactionId, FactionManifest][]).map(([factionId, entry]) => [
      factionId,
      factionId === viewer
        ? {
            done: doneView(entry, true),
            ...(entry.owing === undefined ? {} : { owing: entry.owing.map((owed) => ({ ...owed })) }),
            progress: { ...entry.progress },
            slots: [...entry.slots]
          }
        : { done: doneView(entry, false), progress: {}, slots: entry.slots.map(() => null) }
    ])
  );
  return { factions, held: { ...manifest.held } };
}

function generalsView(general: GeneralsState): GeneralsState {
  return {
    nextIndex: general.nextIndex,
    pending: general.pending.map((entry) => ({
      arrivesOnTurn: entry.arrivesOnTurn,
      factionId: entry.factionId,
      generalId: entry.generalId
    }))
  };
}

function raisedView(definition: RaisedUnitDefinition): RaisedUnitDefinition {
  return {
    factionId: definition.factionId,
    fullStrength: definition.fullStrength,
    ...(definition.generalId === undefined ? {} : { generalId: definition.generalId }),
    id: definition.id,
    ...(definition.serial === undefined ? {} : { serial: definition.serial }),
    type: definition.type
  };
}

function projectView(project: BuildProject): BuildProject {
  switch (project.kind) {
    case "building":
      return { buildingId: project.buildingId, kind: "building" };
    case "development":
      return { developmentId: project.developmentId, kind: "development" };
    case "improvement":
      return { improvement: project.improvement, kind: "improvement" };
    case "link":
      return { a: project.a, b: project.b, kind: "link", work: project.work };
  }
}

function queueView(item: QueueItem): QueueItem {
  return {
    factionId: item.factionId,
    paid: { ...item.paid },
    progress: item.progress,
    project: projectView(item.project)
  };
}

function siteView(site: SubTerritoryState, queue: readonly QueueItem[]): SubTerritoryState {
  return {
    buildings: [...site.buildings],
    development: { ...site.development },
    holder: site.holder,
    port: site.port,
    queue: queue.map(queueView),
    rail: site.rail
  };
}

function trainingView(item: TrainingItem): TrainingItem {
  return {
    factionId: item.factionId,
    paid: { ...item.paid },
    paused: item.paused,
    territoryId: item.territoryId,
    turnsLeft: item.turnsLeft,
    typeId: item.typeId,
    unitId: item.unitId
  };
}

function activeReveals(state: GameState, viewer: FactionId | undefined): GameState["reveals"] {
  return state.reveals.filter((reveal) => reveal.viewerFactionId === viewer && reveal.untilTurn >= state.turnNumber);
}

/**
 * Whose private data an outcome or order carries, and who else may open it:
 * - `territory`: the viewer's recon of that territory opens it (queues, training, purchases);
 * - `holders`: recon of any territory the owner holds opens it (balances and income);
 * - `owner`: nothing opens it (recon and anything whose place is not known, such as a
 *   Replenish for a unit that died this turn);
 * - `outsiders`: everyone but the listed factions reads it (a treaty's public face, which its
 *   parties read in full elsewhere).
 */
type Privacy =
  | { readonly factionIds: readonly FactionId[]; readonly scope: "holders" | "owner" | "outsiders" }
  | { readonly factionIds: readonly FactionId[]; readonly scope: "territory"; readonly territoryId: TerritoryId };

function located(factionIds: readonly FactionId[], territoryId: TerritoryId | undefined): Privacy {
  return territoryId === undefined ? { factionIds, scope: "owner" } : { factionIds, scope: "territory", territoryId };
}

function privacyOf(scenario: Scenario, state: GameState, outcome: TurnOutcome): Privacy | undefined {
  const at = (subTerritoryId: SubTerritoryId): TerritoryId | undefined =>
    requireSubTerritory(scenario, subTerritoryId).territoryId;
  switch (outcome.kind) {
    case "upkeep":
    case "manifest-started":
    case "manifest-progressed":
    case "manifest-waiting":
    case "manifest-slot-lost":
    case "manifest-lost":
    case "manifest-closed":
    case "manifest-aid":
    case "manifest-granted":
    case "manifest-trust":
    case "manifest-owed":
      return { factionIds: [outcome.factionId], scope: "owner" };
    case "manifest-refused":
      return { factionIds: [outcome.order.factionId], scope: "owner" };
    case "income":
      return { factionIds: [outcome.factionId], scope: "holders" };
    case "treaty-signed":
    case "treaty-failed":
    case "treaty-ended":
      return { factionIds: outcome.parties, scope: "owner" };
    case "treaty-announced":
      return { factionIds: outcome.parties, scope: "outsiders" };
    case "treaty-payment":
      return { factionIds: outcome.from === undefined ? [outcome.to] : [outcome.from, outcome.to], scope: "owner" };
    case "treaty-payment-missed":
    case "treaty-item":
      return { factionIds: [outcome.from, outcome.to], scope: "owner" };
    case "treaty-action":
      return { factionIds: [outcome.payer, outcome.actor], scope: "owner" };
    // A secret pact or clause reaches only the sides in it; everything else about pacts, wars and breaches is public.
    case "pact-formed":
    case "pact-left":
    case "pact-ended":
      return outcome.secret === true ? { factionIds: outcome.members, scope: "owner" } : undefined;
    case "notice-given":
      return outcome.secret === true ? { factionIds: outcome.members, scope: "owner" } : undefined;
    case "statement-broken":
      return { factionIds: outcome.audience, scope: "owner" };
    case "promise-broken":
      return outcome.breach.secret === true
        ? { factionIds: [outcome.breach.breaker, ...outcome.breach.against], scope: "owner" }
        : undefined;
    case "passage-revoked":
      return { factionIds: [outcome.by, outcome.to], scope: "owner" };
    case "ultimatum-orders":
      return { factionIds: [outcome.author], scope: "owner" };
    case "ultimatum-answered":
      return { factionIds: outcome.parties, scope: "owner" };
    case "war-case":
    case "war-declared":
    case "war-ended":
    case "crisis-started":
    case "crisis-ended":
      return undefined;
    case "build-queued":
      return located([outcome.order.factionId], at(outcome.order.subTerritoryId));
    case "build-progressed":
    case "build-refunded":
      return located([outcome.factionId], at(outcome.subTerritoryId));
    case "build-forfeited":
      return located([outcome.previousHolder, outcome.newHolder], at(outcome.subTerritoryId));
    case "training-started":
      return located([outcome.order.factionId], outcome.order.territoryId);
    case "training-paused":
    case "training-refunded":
      return located([outcome.factionId], outcome.territoryId);
    case "replenish-applied":
    case "replenish-cancelled":
    case "recon":
    case "grounded":
    case "rejected-order":
      // The order's own rule: a grounded or refused order is as private as the order.
      return orderPrivacy(scenario, state, outcome.order);
    case "interception":
      // A shot-down recon names the territory it flew over: only the fighters and the fliers see it.
      return outcome.reconFactionIds === undefined
        ? undefined
        : { factionIds: [outcome.factionId, ...outcome.reconFactionIds], scope: "owner" };
    // Public: on the board, or every side's to see. Listed one by one, so a new kind
    // cannot be added without deciding who sees it.
    case "air-battle":
    case "air-support":
    case "aircraft-lost":
    case "aircraft-rebased":
    case "battle":
    case "battle-story":
    case "bounced-move":
    case "build-completed":
    case "disbanded-move":
    case "fatigue":
    case "frostbite":
    case "manifest-completed":
    case "manifest-rallied":
    case "manifest-tie":
    case "general-died":
    case "general-sacked":
    case "invalid-order":
    case "move-held-back":
    case "move-intercepted":
    case "move-transit":
    case "ships-lost":
    case "ships-put-to-sea":
    case "no-move":
    case "path-surrender":
    case "pocket-cut":
    case "raid":
    case "rail-damaged":
    case "rallied":
    case "recovered":
    case "reinforcement-arrived":
    case "replacement-arrived":
    case "replacement-due":
    case "successful-move":
    case "territory-flipped":
    case "time-ran-out":
    case "training-completed":
    case "unit-disbanded":
    case "weather-rolled":
    case "withdrew":
      return undefined;
    default: {
      const unknown: never = outcome;
      throw new Error(`No privacy rule for outcome ${JSON.stringify(unknown)}.`);
    }
  }
}

/** Whether a viewer may see data with this privacy, given the territories its recon reveals now. */
function opens(
  scenario: Scenario,
  state: GameState,
  privacy: Privacy | undefined,
  viewer: FactionId | undefined,
  revealed: readonly TerritoryId[]
): boolean {
  if (privacy?.scope === "outsiders") return viewer === undefined || !privacy.factionIds.includes(viewer);
  if (privacy === undefined || (viewer !== undefined && privacy.factionIds.includes(viewer))) return true;
  switch (privacy.scope) {
    case "owner":
      return false;
    case "territory":
      return revealed.includes(privacy.territoryId);
    case "holders":
      return revealed.some((territoryId) =>
        holdersOf(scenario, state, territoryId).some((holder) => privacy.factionIds.includes(holder))
      );
  }
}

/**
 * The outcomes one faction may see. Outcomes carrying another faction's private data
 * (balances, income, queued builds, training, replenishment) are left out unless the viewer's
 * recon reveals that territory, or, for income, a territory that faction holds. Recon results,
 * grounded recon included, reach only their flier. With no viewer only public outcomes are
 * left. Every outcome is public.
 */
export function outcomesFor(
  scenario: Scenario,
  state: GameState,
  outcomes: readonly TurnOutcome[],
  viewer: FactionId | undefined
): readonly TurnOutcome[] {
  const revealed = activeReveals(state, viewer).map((reveal) => reveal.territoryId);
  const sight = seaSight(scenario, state, viewer);
  return outcomes.filter(
    (outcome) =>
      opens(scenario, state, privacyOf(scenario, state, outcome), viewer, revealed) &&
      seenAtSea(scenario, state, outcome, viewer, sight)
  );
}

/** Whose private plans an order carries: purchases, replenishment and recon. Moves and visible actions are public. */
function orderPrivacy(scenario: Scenario, state: GameState, order: Order): Privacy | undefined {
  const factionIds = [order.factionId];
  switch (order.kind) {
    case "move":
    case "withdraw":
    case "sack":
      return undefined;
    case "recruit":
      return located(factionIds, order.territoryId);
    case "build":
      // A refused order may name ground the scenario lacks; it stays its owner's.
      return located(factionIds, scenario.index.subTerritories.get(order.subTerritoryId)?.territoryId);
    case "replenish":
      // A unit that died this turn has no place left, so its Replenish stays its owner's.
      return located(factionIds, state.units[order.unitId]?.territoryId);
    case "disband":
    case "manifest":
      // A Disband until it resolves, and a manifest card, are the owner's alone.
      return { factionIds, scope: "owner" };
    case "air-mission":
      // Recon's target is the flier's alone, whatever the viewer's own recon reveals.
      return isPublicOrder(order) ? undefined : { factionIds, scope: "owner" };
    default:
      return assertNever(order, "order kind");
  }
}

/**
 * Whether every other faction sees this order once the turn is revealed: moves and
 * visible actions (withdraw, sack, raid, patrol and support), not purchases,
 * replenishment, disbanding, manifest cards or recon. Hold counts read only public orders, so hidden ones never show.
 */
export function isPublicOrder(order: Order): boolean {
  switch (order.kind) {
    case "move":
    case "withdraw":
    case "sack":
      return true;
    case "recruit":
    case "build":
    case "replenish":
    case "disband":
    case "manifest":
      return false;
    case "air-mission":
      return order.mission.kind !== "recon";
    default:
      return assertNever(order, "order kind");
  }
}

/**
 * The submitted orders one faction may see once a turn is revealed. Moves and
 * other visible actions stay; other factions' purchases and replenishment stay hidden unless
 * the viewer's recon reveals that territory, and their recon stays hidden.
 */
export function ordersFor(
  scenario: Scenario,
  state: GameState,
  orders: readonly Order[],
  viewer: FactionId | undefined
): readonly Order[] {
  const revealed = activeReveals(state, viewer).map((reveal) => reveal.territoryId);
  const sight = seaSight(scenario, state, viewer);
  return orders.filter(
    (order) =>
      opens(scenario, state, orderPrivacy(scenario, state, order), viewer, revealed) &&
      seenAtSea(scenario, state, order, viewer, sight)
  );
}

/** Whether the viewer's recon reveals this territory now (a viewer's state from `viewFor` keeps only its own reveals). */
export function isRevealed(state: GameState, viewer: FactionId | undefined, territoryId: TerritoryId): boolean {
  return activeReveals(state, viewer).some((reveal) => reveal.territoryId === territoryId);
}

/** The factions holding any part of a territory: its controller, or its sub-territories' holders. */
function holdersOf(scenario: Scenario, state: GameState, territoryId: TerritoryId): readonly FactionId[] {
  const control = state.control[territoryId];
  const fromControl =
    control === undefined ? [] : control.kind === "controlled" ? [control.factionId] : control.factionIds;
  const fromSites = subTerritoriesOf(scenario, territoryId).flatMap((sub) => {
    const holder = state.subTerritories[sub.id]?.holder;
    return holder === undefined ? [] : [holder];
  });
  return [...fromControl, ...fromSites];
}
