// The die's effects in one reading, the passes in one cell, a
// unit's details as tables, and another side's forces as table rows and small cards.
import { describe, expect, it } from "vitest";
import { t } from "../../main/i18n";
import "../../main/i18n/en/card";
import { initialGameState } from "../../main/engine/resolution";
import type { CombatModifier, GameState, UnitId } from "../../main/engine/types";
import { dieEffect, dieEffects, unitDieEffects } from "../../main/presentation/battle/dieEffects";
import { enemySides } from "../../main/presentation/card/forces";
import { factGrid, passesInto } from "../../main/presentation/card/placeFacts";
import { smallUnitCards, unitEffects, unitStats } from "../../main/presentation/card/unitFacts";
import { moveForecast } from "../../main/presentation/orders/forecast";
import { faction, spainWithAir, territory, tiny, unit } from "../support/support";

const scenario = spainWithAir();
const start = initialGameState(scenario);
const republic = faction("republic");
const north = faction("north");
const madrid = territory("madrid");
const castilla = territory("castilla-y-leon");
const wadRas = unit("rep-wad-ras-1");
const fighters = unit("rep-ni52-fighters");
const miaja = unit("rep-general-miaja");

describe("die effects", () => {
  it("name every modifier the engine makes, with its icon, a note and its value on the attacker's roll", () => {
    const modifiers: readonly CombatModifier[] = [
      { kind: "dug-in", level: 2, roll: -4 },
      { factionId: republic, kind: "faction", modifierId: "r", name: "Popular resistance", role: "defence", roll: -1 },
      { kind: "odds-overflow", roll: 1 },
      { halvings: 1, kind: "odds-halving", roll: -2 },
      { factionId: republic, generalId: "g" as never, kind: "general", role: "attack", roll: 1 },
      { generalId: "g" as never, kind: "trait", role: "attack", roll: 1, traitId: "bold" as never },
      { kind: "barricades", roll: -2 },
      { kind: "unit-bonus", points: 8, role: "attack", roll: 1, unitTypeId: "artillery" as never },
      { factionId: republic, kind: "fatigue", role: "attack", roll: -1 },
      { kind: "weather", roll: -2, weatherId: "mud" as never },
      { kind: "amphibious", roll: -2 },
      { kind: "pass", name: "Somosierra", roll: -2 },
      { factionId: republic, kind: "air-support", role: "attack", roll: 2, unitIds: [] },
      { buildingId: "fortifications" as never, kind: "building", roll: -2, subTerritoryId: "x" as never }
    ];
    const effects = modifiers.map((modifier) => dieEffect(scenario, modifier));
    expect(effects.map((effect) => effect.kind)).toEqual([
      "works",
      "resistance",
      "odds",
      "odds",
      "general",
      "general",
      "barricades",
      "arms",
      "fatigue",
      "weather",
      "amphibious",
      "pass",
      "air",
      "fort"
    ]);
    expect(effects.every((effect) => effect.name !== "" && effect.note !== "")).toBe(true);
    expect(effects.map((effect) => effect.value)).toEqual(modifiers.map((modifier) => modifier.roll));
    expect(effects[0]?.name).toBe(t("card.dieWorks", { level: "2" }));
    expect(effects[1]?.name).toBe("Popular resistance");
    expect(effects[9]?.weatherId).toBe("mud");
    expect(effects[11]?.name).toBe("Somosierra pass");
    expect(effects[13]?.name).toBe("Fortifications");
    expect(effects[6]?.name).toBe(t("card.factBarricades"));
  });

  it("leave out what changes nothing, and add up the rest", () => {
    const { effects, total } = dieEffects(scenario, [
      { kind: "barricades", roll: -2 },
      { kind: "amphibious", roll: 0 },
      { kind: "odds-overflow", roll: 1 }
    ]);
    expect(effects.map((effect) => effect.kind)).toEqual(["barricades", "odds"]);
    expect(total).toBe(-1);
  });

  it("give a unit's own effects, attacking and defending: a general's command both ways, nothing for a plain unit", () => {
    const general = unitDieEffects(scenario, start, miaja);
    expect(general.attacking.some((effect) => effect.kind === "general" && effect.value > 0)).toBe(true);
    expect(general.defending.some((effect) => effect.kind === "general" && effect.value < 0)).toBe(true);
    const tired: GameState = { ...start, units: { ...start.units, [wadRas]: { ...start.units[wadRas]!, fatigue: 3 } } };
    expect(unitDieEffects(scenario, tired, wadRas).attacking.map((effect) => effect.kind)).toContain("fatigue");
    expect(unitDieEffects(scenario, start, "nobody" as UnitId)).toEqual({ attacking: [], defending: [] });
  });

  it("are the attack's in its forecast", () => {
    const madridUnits = Object.values(start.units).filter(
      (each) => each.factionId === republic && each.territoryId === madrid && each.id !== fighters
    );
    const orders = madridUnits.map((each) => ({
      factionId: republic,
      from: madrid,
      kind: "move" as const,
      to: castilla,
      unitId: each.id
    }));
    const view = moveForecast(scenario, start, republic, "invade", castilla, [], orders);
    expect(view.die?.length).toBeGreaterThan(0);
    expect(moveForecast(scenario, start, republic, "invade", castilla, [], []).die).toBeUndefined();
  });
});

describe("the mountain passes", () => {
  it("share one cell, whose note names them all and says only one counts", () => {
    const names = passesInto(scenario, castilla);
    expect(names.length).toBeGreaterThan(1);
    const cells = factGrid(scenario, start, republic, castilla).filter((fact) => fact.kind === "pass");
    expect(cells).toHaveLength(1);
    expect(cells[0]).toMatchObject({ die: -2, label: "Mountain passes" });
    for (const name of names) expect(cells[0]?.note).toContain(name);
    expect(cells[0]?.note).toContain("Only one counts"); // wording-ok: sentence assembled from several catalog lines, scenario names or fragments of one
    expect(passesInto(tiny(), tiny().territories[0]!.id)).toEqual([]);
  });
});

describe("a unit's details", () => {
  it("are its attack, defence, men of full strength, fatigue, morale, moves and upkeep in each resource", () => {
    const stats = unitStats(scenario, start, wadRas);
    expect(stats.map((stat) => stat.kind)).toEqual([
      "attack",
      "defence",
      "men",
      "fatigue",
      "morale",
      "moves",
      "money",
      "people"
    ]);
    expect(stats.find((stat) => stat.kind === "fatigue")?.value).toBe(
      `0 of ${String(scenario.d20.fatigue.demoralizedLevel)}`
    );
    expect(stats.find((stat) => stat.kind === "morale")?.value).toBe(t("card.moraleSteady"));
    const low = {
      ...start,
      units: {
        ...start.units,
        [wadRas]: { ...start.units[wadRas]!, morale: { ...start.units[wadRas]!.morale, demoralized: true } }
      }
    };
    expect(unitStats(scenario, low, wadRas).find((stat) => stat.kind === "morale")?.value).toBe(t("card.demoralized"));
    const men = stats.find((stat) => stat.kind === "men")!;
    expect(men.bar?.max).toBeGreaterThanOrEqual(men.bar!.value);
    expect(men.value).toMatch(/^[\d,]+ of [\d,]+$/u);
    expect(stats.find((stat) => stat.kind === "moves")?.label).toBe(t("card.factMoves"));
    expect(stats.find((stat) => stat.kind === "money")?.label).toBe("Funds upkeep");
    expect(unitStats(scenario, start, fighters).find((stat) => stat.kind === "moves")?.label).toBe(t("card.factRange"));
    expect(unitStats(scenario, start, "nobody" as UnitId)).toEqual([]);
    // No economy: no upkeep rows, and the effect lines leave upkeep to the table when asked.
    const small = tiny();
    const [first] = Object.values(initialGameState(small).units);
    expect(unitStats(small, initialGameState(small), first!.id).map((stat) => stat.kind)).toEqual([
      "attack",
      "defence",
      "men",
      "fatigue",
      "morale",
      "moves"
    ]);
    expect(unitEffects(scenario, start, wadRas, false)).toEqual([t("card.effectNone")]);
  });
});

describe("another side's forces", () => {
  it("are a row per side, and its units as small cards", () => {
    const sides = enemySides(scenario, start, republic, castilla);
    expect(sides).toHaveLength(1);
    expect(sides[0]).toMatchObject({ attack: 8, factionId: north, side: "Northern Insurgent Command" });
    expect(sides[0]!.units).toBeGreaterThan(0);
    expect(enemySides(scenario, start, republic, madrid)).toEqual([]);
    const theirs = Object.values(start.units).filter(
      (each) => each.territoryId === castilla && each.factionId === north
    );
    const cards = smallUnitCards(scenario, start, theirs);
    expect(cards).toHaveLength(theirs.length);
    expect(cards[0]).toMatchObject({ unitId: theirs[0]!.id });
    expect(cards[0]!.fullMen).toBeGreaterThanOrEqual(cards[0]!.men);
  });
});
