import { type Armies, compareIds, removeArmies, replaceArmies } from "../board";
import { type BattleInput, fight, type PendingBattle, rollD20 } from "../d20/battle";
import type { Casualties } from "../d20/grades";
import { hostile } from "../d20/sides";
import type { CombatHookContext } from "../hooks";
import { isSeaZone } from "../lookup";
import { isShip } from "../movement/voyage";
import type { Phase, TurnDraft } from "../phases/draft";
import type { CombatModifier, FactionId, GameState, Scenario, TerritoryId, UnitState } from "../types";
import { onGroundBoard, requireTypeOfUnit } from "../units/lookup";

/**
 * Battles at sea, fought after the land battles of the turn (step 7), zone by zone in id order,
 * on the d20 table as on land, with dice from the `naval` stream:
 *
 * 1. Fleets of sides at war in one zone fight. The attacker is the strongest fleet that arrived
 *    this turn (else the strongest there, then id order); it fights the strongest fleet at war with
 *    it, and so on while two fleets at war are left, at most once per fleet a turn.
 * 2. Then each fleet attacks the armies at sea there of every side at war with it. The army fights
 *    at the scenario's `atSeaDefence` (`atSeaModifiers`), and never attacks a ship: whatever the
 *    table's row for the attacker, the fleet takes no losses and no morale effect.
 *
 * Nothing at sea retreats or is taken: losses and morale are the table's, and the fleets stay.
 */
export const fightAtSea: Phase = (draft) => {
  const { scenario } = draft.input;
  const zones = [...new Set(Object.values(draft.armies).map((unit) => unit.territoryId))]
    .filter((id) => isSeaZone(scenario, id))
    .sort(compareIds);
  if (zones.length === 0) return draft;
  const board: GameState = {
    ...draft.input.start,
    raised: draft.areaState.raised,
    ...(draft.areaState.diplomacy === undefined ? {} : { diplomacy: draft.areaState.diplomacy })
  };
  // Naval battles come after every land battle in the turn's numbering, so no land retreat or air battle is read as theirs.
  let next = draft.meetings.battles.length + draft.front.battles.length + draft.standing.length;
  let armies = draft.armies;
  const battles: PendingBattle[] = [];
  const roll = (engagement: Parameters<typeof fight>[3], shipsUnhurt: boolean): PendingBattle => {
    const index = next;
    next += 1;
    const input: BattleInput = {
      start: draft.input.start,
      weather: draft.areaState.weather ?? draft.input.start.weather
    };
    const die = rollD20(draft.input.streams("naval", index));
    const fought = fight(scenario, input, armies, engagement, index, die);
    const battle = {
      ...fought,
      ...(shipsUnhurt ? { attackerCasualties: unhurt(armies, engagement) } : {}),
      ground: 0 as const
    };
    const casualties = [battle.attackerCasualties, battle.defenderCasualties];
    for (const side of casualties) {
      const gone = side.losses.filter((loss) => loss.destroyed).map((loss) => loss.unitId);
      armies = removeArmies(replaceArmies(armies, side.survivors), gone);
    }
    const territoryId = engagement.context.territoryId as TerritoryId;
    return {
      battle,
      report: {
        demoralizedUnitIds: casualties.flatMap((side) => side.demoralized),
        losses: casualties.flatMap((side) => side.losses),
        retreats: [],
        surrenderedUnitIds: []
      },
      site: { kind: "standing", occupation: { kind: "held" }, territoryId }
    };
  };
  for (const zoneId of zones) {
    for (const engagement of fleetBattles(scenario, draft, board, () => armies, zoneId))
      battles.push(roll(engagement(), false));
    for (const engagement of armyBattles(scenario, board, () => armies, zoneId)) battles.push(roll(engagement(), true));
  }
  return { ...draft, armies, standing: [...draft.standing, ...battles] };
};

type Engagement = Parameters<typeof fight>[3];

/** The attacking ships as they were: an army at sea never hurts a ship. */
function unhurt(armies: Armies, engagement: Engagement): Casualties {
  return {
    demoralized: [],
    losses: [],
    survivors: engagement.attackers.flatMap(({ unit }) => armies[unit.id] ?? [])
  };
}

/** Each side's ships in a zone. */
function fleetsIn(
  scenario: Scenario,
  raised: GameState["raised"],
  armies: Armies,
  zoneId: TerritoryId
): ReadonlyMap<FactionId, UnitState[]> {
  const fleets = new Map<FactionId, UnitState[]>();
  for (const unit of Object.values(armies)) {
    if (unit.territoryId !== zoneId || !isShip(scenario, raised, unit.id)) continue;
    fleets.set(unit.factionId, [...(fleets.get(unit.factionId) ?? []), unit]);
  }
  return fleets;
}

/** A fleet's weight, to rank fleets: its ships' attack times their men. */
function strength(scenario: Scenario, raised: GameState["raised"], units: readonly UnitState[]): number {
  return units.reduce((sum, unit) => sum + requireTypeOfUnit(scenario, raised, unit.id).attack * unit.strength, 0);
}

/**
 * The fleet battles of one zone, each built when its turn comes (`current` gives the units as the
 * earlier battles left them).
 */
function* fleetBattles(
  scenario: Scenario,
  draft: TurnDraft,
  board: GameState,
  current: () => Armies,
  zoneId: TerritoryId
): Generator<() => Engagement> {
  const fought = new Set<FactionId>();
  for (;;) {
    const raised = board.raised;
    const fleets = [...fleetsIn(scenario, raised, current(), zoneId)].filter(([id]) => !fought.has(id));
    const order = (left: [FactionId, UnitState[]], right: [FactionId, UnitState[]]): number =>
      strength(scenario, raised, right[1]) - strength(scenario, raised, left[1]) || compareIds(left[0], right[0]);
    const arrived = (ships: readonly UnitState[]): boolean =>
      ships.some((ship) => (draft.orders.origins.get(ship.id) ?? zoneId) !== zoneId);
    const ranked = [...fleets].sort(order);
    const attackers = [
      ...ranked.filter(([, ships]) => arrived(ships)),
      ...ranked.filter(([, ships]) => !arrived(ships))
    ];
    const pair = attackers
      .map(([attacker]) => {
        const target = ranked.find(([id]) => hostile(scenario, board, attacker, id));
        return target === undefined ? undefined : ([attacker, target[0]] as const);
      })
      .find((found) => found !== undefined);
    if (pair === undefined) return;
    const [attacker, defender] = pair;
    fought.add(attacker).add(defender);
    yield () => {
      const now = fleetsIn(scenario, raised, current(), zoneId);
      return engagementOf(attacker, now.get(attacker) ?? [], defender, now.get(defender) ?? [], zoneId);
    };
  }
}

/** Each fleet's attack on the armies at sea in its zone of the sides at war with it; every fleet attacks. */
function* armyBattles(
  scenario: Scenario,
  board: GameState,
  current: () => Armies,
  zoneId: TerritoryId
): Generator<() => Engagement> {
  const fleets = [...fleetsIn(scenario, board.raised, current(), zoneId).keys()].sort(compareIds);
  for (const attacker of fleets) {
    const targets = [
      ...new Set(
        Object.values(current())
          .filter(
            (unit) =>
              unit.territoryId === zoneId &&
              onGroundBoard(scenario, board.raised, unit.id) &&
              hostile(scenario, board, attacker, unit.factionId)
          )
          .map((unit) => unit.factionId)
      )
    ].sort(compareIds);
    for (const defender of targets) {
      // Every fleet listed here is still afloat: the fleet battles came first, and armies never sink ships.
      yield () => {
        const armies = Object.values(current()).filter(
          (unit) =>
            unit.territoryId === zoneId && unit.factionId === defender && onGroundBoard(scenario, board.raised, unit.id)
        );
        const ships = fleetsIn(scenario, board.raised, current(), zoneId).get(attacker) ?? [];
        return engagementOf(attacker, ships, defender, armies, zoneId);
      };
    }
  }
}

function engagementOf(
  attacker: FactionId,
  attackers: readonly UnitState[],
  defender: FactionId,
  defenders: readonly UnitState[],
  zoneId: TerritoryId
): Engagement {
  return {
    attackerFactionId: attacker,
    attackers: attackers.map((unit) => ({ from: zoneId, unit })),
    context: { attackerFactionId: attacker, defenderFactionIds: [defender], diggingIn: false, territoryId: zoneId },
    defenderRole: "defence",
    defenders: defenders.map((unit) => ({ from: zoneId, unit }))
  };
}

/**
 * An army at sea attacked by a fleet fights at the scenario's `atSeaDefence` (negative, from the
 * army's view), which the attacker's roll gains.
 */
export function atSeaModifiers(context: CombatHookContext): readonly CombatModifier[] {
  const { scenario, state, territoryId } = context;
  const defence = scenario.d20.modifiers.atSeaDefence ?? 0;
  if (defence === 0 || !isSeaZone(scenario, territoryId)) return [];
  const armies = (context.defenderUnitIds ?? []).some((id) => onGroundBoard(scenario, state.raised, id));
  return armies ? [{ kind: "at-sea", roll: -defence }] : [];
}
