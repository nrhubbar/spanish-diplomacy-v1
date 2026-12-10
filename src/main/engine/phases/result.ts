import { casualtiesAfter } from "../casualties";
import { foughtAfter } from "../fought";
import { battleOutcome, type PendingBattle } from "../d20/battle";
import { tellStory } from "../d20/story";
import { ordersWithUltimatums } from "../diplomacy/ultimatum";
import { diffCities, diffControl } from "../control";
import type { Settled } from "../retreat";
import type {
  BattleOutcome,
  BounceCause,
  FactionId,
  NoMoveOutcome,
  Retreat,
  TurnOutcome,
  TurnResolutionResult,
  UnitId
} from "../types";
import { isPublicOrder } from "../visibility";
import { draftState, type TurnDraft } from "./draft";

/**
 * The turn's report from its last draft. Every valid move is reported once: as a reinforcement,
 * an unopposed move, a bounce without a battle, or through the battles its army fought in (a
 * meeting winner may fight twice). Outcomes come in this order: moves, battles, impossible and
 * rejected orders, holds, recoveries, then the events.
 */
export function turnResult(draft: TurnDraft): TurnResolutionResult {
  const { scenario, start, submissions } = draft.input;
  const { orders, settled } = draft;
  const battles: BattleOutcome[] = [
    ...draft.meetings.battles,
    ...[...draft.front.battles, ...draft.standing].map((battle) => withDepartures(battle, settled))
  ];
  // Battles with several sides, told once every retreat is known: after the battles.
  const stories = [...draft.front.stories, ...draft.standingStories].map((story) => tellStory(story, battles, settled));
  const moveOutcomes = new Map<UnitId, TurnOutcome>([
    ...orders.reinforcements.map((order): [UnitId, TurnOutcome] => [
      order.unitId,
      { kind: "reinforcement-arrived", order }
    ]),
    ...draft.meetings.bounced.map((outcome): [UnitId, TurnOutcome] => [outcome.order.unitId, outcome]),
    ...draft.front.arrivals.map((outcome): [UnitId, TurnOutcome] => [outcome.order.unitId, outcome]),
    ...settled.flatMap((entry): [UnitId, TurnOutcome][] => {
      const outcome = standoffOutcome(entry);
      return outcome === undefined ? [] : [[entry.leaving.unitId, outcome]];
    })
  ]);
  const { result: victory } = draft.victory;
  const outcomes: readonly TurnOutcome[] = [
    ...orders.valid.flatMap((order) => moveOutcomes.get(order.unitId) ?? []),
    ...battles,
    ...stories,
    ...orders.invalid,
    ...orders.rejected,
    ...holdOutcomes(draft),
    ...draft.recovered,
    ...draft.events
  ];
  return {
    cityChanges: diffCities(scenario, start.cityControl, draft.control.cityControl),
    controlChanges: diffControl(scenario, start.control, draft.control.control),
    finalState: {
      ...draftState(draft),
      ...casualtiesAfter(scenario, start, outcomes),
      ...foughtAfter(scenario, start, outcomes)
    },
    outcomes,
    progress: draft.victory.progress,
    subTerritoryChanges: draft.subTerritoryChanges,
    // The orders that ran, an ultimatum's included: once run they are ordinary orders of their sender.
    submittedOrders: ordersWithUltimatums(scenario, start, submissions),
    ...(victory === undefined ? {} : { victory })
  };
}

/** Retreats and surrenders are reported in the battle that caused them. */
function withDepartures(pending: PendingBattle, settled: readonly Settled[]): BattleOutcome {
  const mine = settled.filter(
    (entry) => "battleIndex" in entry.leaving.report && entry.leaving.report.battleIndex === pending.battle.index
  );
  const retreats = mine.flatMap((entry): Retreat[] =>
    entry.kind === "retreated" ? [{ from: entry.leaving.from, to: entry.to, unitId: entry.leaving.unitId }] : []
  );
  const surrendered = mine.flatMap((entry) => (entry.kind === "surrendered" ? [entry] : []));
  const report = { ...pending.report, retreats, surrenderedUnitIds: surrendered.map((entry) => entry.leaving.unitId) };
  const outcome = battleOutcome(pending.battle, pending.site, report);
  if (surrendered.length === 0) return outcome;
  return {
    ...outcome,
    surrenderedMen: Object.fromEntries(surrendered.map((entry) => [entry.leaving.unitId, entry.men]))
  };
}

/** An entry tie bounces without a battle; the move reports where its army ended. */
function standoffOutcome(entry: Settled): TurnOutcome | undefined {
  const { report } = entry.leaving;
  if (!("order" in report)) {
    return undefined;
  }
  const { order } = report;
  const cause: BounceCause = { kind: "standoff", opposingFactionIds: report.opposingFactionIds };
  switch (entry.kind) {
    case "home":
      return { cause, kind: "bounced-move", order };
    case "retreated":
      return { cause, kind: "bounced-move", order, retreatedTo: entry.to };
    case "surrendered":
      return { capturedByFactionId: requireTaker(entry.takenBy), cause, kind: "disbanded-move", men: entry.men, order };
  }
}

function requireTaker(factionId: FactionId | undefined): FactionId {
  if (factionId === undefined) {
    throw new Error("Invariant violated: a returning army surrendered without its origin being taken.");
  }
  return factionId;
}

function holdOutcomes(draft: TurnDraft): readonly NoMoveOutcome[] {
  const { scenario, start, submissions } = draft.input;
  const executed = ordersWithUltimatums(scenario, start, submissions);
  return scenario.factions.flatMap((faction): NoMoveOutcome[] => {
    // Only public orders count, so a turn of hidden orders alone reads as one without orders.
    // The orders that ran count, an ultimatum's included, as orders of their sender.
    if (executed.some((order) => order.factionId === faction.id && isPublicOrder(order))) {
      return [];
    }
    const units = Object.values(start.units).filter((unit) => unit.factionId === faction.id);
    return units.length === 0
      ? [{ factionId: faction.id, kind: "no-move" }]
      : units.map((unit) => ({ factionId: faction.id, kind: "no-move", unitId: unit.id }));
  });
}
