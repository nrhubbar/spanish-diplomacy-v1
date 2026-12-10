import { battleModifiers, type FightingSide } from "../../engine/d20/modifiers";
import { subTerritoryYield } from "../../engine/economy/income";
import { sumResources } from "../../engine/economy/resources";
import { passName } from "../../engine/network/links";
import { subTerritoriesOf } from "../../engine/lookup";
import { heldBy, holdersIn, isContested, isPartitioned } from "../../engine/partition/holders";
import { weatherIn } from "../../engine/weather";
import { worksRoll } from "../../engine/works";
import type {
  CombatModifier,
  CombatRole,
  FactionId,
  GameState,
  Scenario,
  SubTerritoryId,
  TerritoryId,
  WeatherId
} from "../../engine/types";
import { formatNumber, t } from "../../i18n";
import "../../i18n/en/card";
import { groupFigures } from "./army";
import { signedResourceAmount } from "../economy/amounts";
import { dieEffect, type DieKind } from "../battle/dieEffects";
import { factionName, listNames } from "../words/names";
import { groundHere } from "./forces";

/**
 * The top of a place's card: who holds it and the contested line, and the facts grid (each
 * figure with the name its icon is read by). Contested ground is said here and nowhere else.
 */

/** Who holds the place, and the contested line when it applies. */
export interface PlaceFacts {
  readonly contested?: string;
  /** The words: the holder's name, the districts held, or that no one holds it. */
  readonly holder: string;
  /** The one side that holds the place, drawn with its flag before its name. */
  readonly holderFactionId?: FactionId;
}

/** The place is contested under the provinces module: no income, no building, no recruiting. */
export function contestedHere(scenario: Scenario, view: GameState, territoryId: TerritoryId): boolean {
  return isPartitioned(scenario) && isContested(scenario, view, territoryId);
}

/** The holder by name, with no "Yours" or "Held by": the flag beside it says whose. */
function holderFact(
  scenario: Scenario,
  view: GameState,
  factionId: FactionId,
  territoryId: TerritoryId
): Pick<PlaceFacts, "holder" | "holderFactionId"> {
  const control = view.control[territoryId];
  if (control === undefined) return { holder: t("card.heldByNone") };
  if (control.kind === "contested") {
    if (!isPartitioned(scenario)) return { holder: t("card.contestedShort") };
    const own = heldBy(scenario, view.subTerritories, territoryId, factionId).length;
    return { holder: t("card.districtsHeld", { own, total: subTerritoriesOf(scenario, territoryId).length }) };
  }
  return { holder: factionName(scenario, control.factionId), holderFactionId: control.factionId };
}

export function placeFacts(
  scenario: Scenario,
  view: GameState,
  factionId: FactionId,
  territoryId: TerritoryId
): PlaceFacts {
  const holder = holderFact(scenario, view, factionId, territoryId);
  if (!contestedHere(scenario, view, territoryId)) return holder;
  return { contested: scenario.rules.economy === "none" ? t("card.contestedShort") : t("card.contested"), ...holder };
}

/** The icon a fact is drawn with; the icon is all the grid shows of its name. */
export type FactKind = "attack" | "defence" | "men" | "money" | "people" | "moves" | "morale" | DieKind;

/**
 * One cell of the facts grid: its icon, the name the icon is read by, what it means (its note),
 * the figure beside it, and its value on the attacker's die when it changes the roll.
 */
export interface Fact {
  /** The signed change to the attacker's roll; set on every cell that can change it, 0 included. */
  readonly die?: number;
  readonly kind: FactKind;
  readonly label: string;
  readonly note: string;
  readonly value: string;
  /** The weather's own icon, for the weather cell. */
  readonly weatherId?: WeatherId;
}

/** What the place pays its one holder a turn, a cell for each resource; none without an economy, a holder, or while contested. */
function incomeFacts(scenario: Scenario, view: GameState, territoryId: TerritoryId): readonly Fact[] {
  if (scenario.rules.economy === "none" || contestedHere(scenario, view, territoryId)) return [];
  const holders = holdersIn(scenario, view.subTerritories, territoryId);
  if (holders.length !== 1) return [];
  const total = sumResources(
    ...subTerritoriesOf(scenario, territoryId).flatMap((sub) => {
      const site = view.subTerritories[sub.id];
      return site === undefined ? [] : [subTerritoryYield(scenario, site)];
    })
  );
  // The first resource is money, every other one people (Funds, Manpower), as the top bar draws them.
  return scenario.resources.map((resource, index): Fact => ({
    kind: index === 0 ? "money" : "people",
    label: t("card.factIncome", { resource: resource.name }),
    note: t("card.note.income", { resource: resource.name }),
    value: signedResourceAmount(scenario, resource.id, total[resource.id] ?? 0)
  }));
}

/** The works there, their level, and what they take off an assault's roll when their side defends it; named for another side's. */
function worksFacts(
  scenario: Scenario,
  view: GameState,
  factionId: FactionId,
  territoryId: TerritoryId
): readonly Fact[] {
  const works = view.fortification[territoryId];
  if (works === undefined || works.level <= 0) return [];
  const label =
    works.factionId === factionId
      ? t("card.factWorks")
      : t("card.factWorksBy", { side: factionName(scenario, works.factionId) });
  // Only the works of a side holding or defending the place count in an assault on it: others' get no chip.
  const counts = defendersOf(view, territoryId).includes(works.factionId);
  return [
    {
      ...(counts ? { die: -worksRoll(scenario, works.level) } : {}),
      kind: "works",
      label,
      note: t("card.note.works"),
      value: t("card.factWorksLevel", { level: works.level })
    }
  ];
}

/** This turn's weather there, and what it does to an attacker's roll, "+0" when nothing. */
function weatherFacts(scenario: Scenario, view: GameState, territoryId: TerritoryId): readonly Fact[] {
  const weather = weatherIn(scenario, view, territoryId);
  if (weather === undefined) return [];
  return [
    {
      die: weather.attackRoll,
      kind: "weather",
      label: t("card.factWeather"),
      note: t("card.note.weather"),
      value: weather.name,
      weatherId: weather.id
    }
  ];
}

/** Who would defend the place: its holder, or every side sharing it. */
function defendersOf(view: GameState, territoryId: TerritoryId): readonly FactionId[] {
  const control = view.control[territoryId];
  if (control === undefined) return [];
  return control.kind === "contested" ? control.factionIds : [control.factionId];
}

/** The place's own die modifiers as an attack on it would meet them, with no armies on either side (so only the place counts). */
export function placeModifiers(
  scenario: Scenario,
  view: GameState,
  territoryId: TerritoryId
): readonly CombatModifier[] {
  const defenders = defendersOf(view, territoryId);
  const attacker = scenario.factions.find((faction) => !defenders.includes(faction.id))?.id;
  if (attacker === undefined || defenders.length === 0) return [];
  const nobody = (role: CombatRole): FightingSide => ({ role, side: { armies: [], value: 0 }, units: [] });
  return battleModifiers(
    scenario,
    view,
    view.weather,
    { attackerFactionId: attacker, defenderFactionIds: defenders, diggingIn: true, territoryId },
    nobody("attack"),
    nobody("defence")
  );
}

/** A place's own die modifier as a cell; the works and the weather have cells of their own. */
function modifierFact(scenario: Scenario, modifier: CombatModifier): readonly Fact[] {
  switch (modifier.kind) {
    case "barricades":
    case "faction":
    case "building": {
      const effect = dieEffect(scenario, modifier);
      return [{ die: effect.value, kind: effect.kind, label: effect.name, note: effect.note, value: "" }];
    }
    default:
      return [];
  }
}

/**
 * The die modifiers the place gives its defender (barricades, a side's resistance,
 * fortifications), then its mountain passes. Signed as the attacker's roll.
 */
function modifierFacts(scenario: Scenario, view: GameState, territoryId: TerritoryId): readonly Fact[] {
  return [
    ...placeModifiers(scenario, view, territoryId).flatMap((modifier) => modifierFact(scenario, modifier)),
    ...passFacts(scenario, territoryId)
  ];
}

/** The mountain passes into a place: links with one end in it and the other outside, by name. */
export function passesInto(scenario: Scenario, territoryId: TerritoryId): readonly string[] {
  const inside = (sub: SubTerritoryId): boolean => scenario.index.subTerritories.get(sub)?.territoryId === territoryId;
  return [
    ...new Set(
      scenario.links.flatMap((link) => {
        const name = passName(link);
        return name !== undefined && inside(link.a) !== inside(link.b) ? [name] : [];
      })
    )
  ];
}

/**
 * One cell for every mountain pass into the place. The engine counts at
 * most one pass a battle, and only when every attacker crosses one, so the passes share a cell
 * whose note names them.
 */
function passFacts(scenario: Scenario, territoryId: TerritoryId): readonly Fact[] {
  const roll = scenario.linkModifiers.pass?.defenderRoll ?? 0;
  const names = passesInto(scenario, territoryId);
  if (roll === 0 || names.length === 0) return [];
  // The scenario's pass roll is already the change to the attacker's roll, negative.
  return [
    {
      die: roll,
      kind: "pass",
      label: t("card.factPasses", { count: names.length }),
      note: t("card.note.passes", { count: names.length, passes: listNames(names) }),
      value: ""
    }
  ];
}

/**
 * The facts grid, two columns of icon and figure like a printed data card. The
 * forces' attack, defence and men (the viewer's own when they stand there, else everyone's),
 * the income, the works, the weather, then each die modifier that applies there.
 * every cell that changes the roll carries its value on the attacker's die.
 */
export function factGrid(
  scenario: Scenario,
  view: GameState,
  factionId: FactionId,
  territoryId: TerritoryId
): readonly Fact[] {
  const here = groundHere(scenario, view, territoryId);
  const own = here.filter((unit) => unit.factionId === factionId);
  const figures = groupFigures(scenario, view, own.length > 0 ? own : here);
  return [
    { kind: "attack", label: t("card.factAttack"), note: t("card.note.attack"), value: String(figures.attack) },
    { kind: "defence", label: t("card.factDefence"), note: t("card.note.defence"), value: String(figures.defence) },
    { kind: "men", label: t("card.factMen"), note: t("card.note.men"), value: formatNumber(figures.strength) },
    ...incomeFacts(scenario, view, territoryId),
    ...worksFacts(scenario, view, factionId, territoryId),
    ...weatherFacts(scenario, view, territoryId),
    ...modifierFacts(scenario, view, territoryId)
  ];
}
