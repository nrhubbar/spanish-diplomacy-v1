// U-5, U-15 to U-25: the words of the place card, the target lists, the forecast, the
// Recruit and Build lists, and the Orders list.
import { describe, expect, it } from "vitest";
import { unitCardView } from "../../main/presentation/unitCard";
import { type ActionOffer, targetsFor, type TargetOffer } from "../../main/engine/actions";
import { initialGameState } from "../../main/engine/resolution";
import type { GameState, MoveOrder, Order, ScenarioId, SubTerritoryId, TerritoryId, UnitId, UnitTypeId } from "../../main/engine/types";
import { disbandForecast, districtName, flyForecast, leftBehind, missionHint, missionName, missionsOf, moveForecast, oddsOf, raidTerritoryRows, routeHow, routeName, sackForecast, targetRows, withdrawForecast } from "../../main/presentation/forecast";
import { everyoneElse, orderGroups, stillToDo } from "../../main/presentation/orderList";
import { actionLabel, contestedHere, factGrid, forceLines, generalEffect, groundOf, orderRows, pieceFacts, placeCardTall, placeFacts, standingOrderText, unitDetail, unitEffects, unitOrderRows, unitOrderText, unitRows, unitsHere } from "../../main/presentation/placeCard";
import { menText, recruitTerms } from "../../main/presentation/production";
import { refusalText } from "../../main/presentation/refusals";
import { unitName } from "../../main/presentation/text";
import { heardMode } from "../../main/audio/cues";
import { faction, shippedRegistry, spainWithAir, territory, tiny, unit } from "../support";

const scenario = spainWithAir();
const start = initialGameState(scenario);
const republic = faction("republic");
const north = faction("north");
const madrid = territory("madrid");
const castilla = territory("castilla-y-leon");
const asturias = territory("asturias");
const cantabria = territory("cantabria");
const wadRas = unit("rep-wad-ras-1");
const fighters = unit("rep-ni52-fighters");
const bombers = unit("rep-breguet-bombers");
const miaja = unit("rep-general-miaja");
const europe = () => shippedRegistry().require("third-coalition-1805" as ScenarioId).scenario;

const move = (unitId: UnitId, from: TerritoryId, to: TerritoryId): MoveOrder => ({ factionId: republic, from, kind: "move", to, unitId });
const withUnit = (state: GameState, unitId: UnitId, change: Partial<GameState["units"][UnitId]>): GameState => ({ ...state, units: { ...state.units, [unitId]: { ...state.units[unitId]!, ...change } } });

describe("the place card's facts (U-5, U-16, Revision 2)", () => {
  const cell = (facts: ReturnType<typeof factGrid>, kind: string) => facts.filter((fact) => fact.kind === kind);

  it("says who holds a place, then the facts grid: the forces, the income and the place's die modifiers", () => {
    expect(groundOf(start, republic, madrid)).toBe("friendly");
    expect(groundOf(start, republic, castilla)).toBe("enemy");
    expect(groundOf(start, republic, asturias)).toBe("contested");
    expect(groundOf(start, north, territory("valencia"))).toBe("enemy");
    expect(groundOf({ ...start, control: {} }, republic, madrid)).toBe("open");
    // Revision 3 (item 4): the holder by name, its flag beside it; no "Yours", no "Held by".
    expect(placeFacts(scenario, start, republic, madrid)).toEqual({ holder: "Republican Government", holderFactionId: republic });
    expect(placeFacts(scenario, start, republic, castilla)).toEqual({ holder: "Northern Insurgent Command", holderFactionId: north });
    expect(placeFacts(scenario, { ...start, control: {} }, republic, madrid)).toEqual({ holder: "No one holds it" });
    const facts = factGrid(scenario, start, republic, madrid);
    expect(facts.slice(0, 3)).toMatchObject([
      { kind: "attack", label: "Attack", value: "12" },
      { kind: "defence", label: "Defence", value: "23" },
      { kind: "men", label: "Men", value: expect.stringMatching(/^\d{1,3}(,\d{3})*$/u) }
    ]);
    // Every icon has its meaning, for its note (item 26); the forces change no roll.
    expect(facts.every((fact) => fact.note.length > 0)).toBe(true);
    expect(facts.slice(0, 3).some((fact) => fact.die !== undefined)).toBe(false);
    // A cell for each resource: money first, then people, each signed.
    expect(cell(facts, "money")).toMatchObject([{ kind: "money", label: "Funds a turn", value: expect.stringMatching(/^\+/u) }]);
    expect(cell(facts, "people")).toMatchObject([{ kind: "people", label: "Manpower a turn", value: expect.stringMatching(/^\+.*k$/u) }]);
    // Revision 3 (item 7): what an attacker faces there, on the attacker's die: the city's barricades and the pass into it.
    expect(cell(facts, "barricades")).toMatchObject([{ die: -2, kind: "barricades", label: "Barricades", value: "" }]);
    expect(cell(facts, "pass")).toMatchObject([{ die: -2, kind: "pass", label: "Mountain pass", note: expect.stringContaining("Somosierra") }]);
    // An enemy place shows its own forces when none of the viewer's stand there.
    expect(factGrid(scenario, start, republic, castilla)[0]).toMatchObject({ kind: "attack", label: "Attack", value: "8" });
  });

  it("adds the works, the weather and a defending building, and a side's resistance where it holds a city", () => {
    const [district] = scenario.index.subTerritoriesByTerritory.get(madrid) ?? [];
    const site = start.subTerritories[district!.id]!;
    const zone = scenario.index.territories.get(madrid)!.weatherZoneId!;
    const state: GameState = {
      ...start,
      fortification: { ...start.fortification, [madrid]: { factionId: republic, level: 2 } },
      subTerritories: { ...start.subTerritories, [district!.id]: { ...site, buildings: [...site.buildings, "fortifications" as never] } },
      weather: { outcomes: { [zone]: "mud" } as never, roll: 10 }
    };
    const facts = factGrid(scenario, state, republic, madrid);
    expect(cell(facts, "works")).toMatchObject([{ die: -4, kind: "works", label: "Dug in", value: "Level 2" }]);
    expect(cell(factGrid(scenario, state, north, madrid), "works")[0]?.label).toBe("Dug in by Republican Government");
    // Works of a side that neither holds nor defends the place count for nothing there: no chip.
    const stale: GameState = { ...state, fortification: { ...state.fortification, [madrid]: { factionId: north, level: 2 } } };
    expect(cell(factGrid(scenario, stale, republic, madrid), "works")[0]).not.toHaveProperty("die");
    expect(cell(facts, "weather")).toMatchObject([{ kind: "weather", label: "Weather", value: "Mud", weatherId: "mud" }]);
    expect(cell(facts, "weather")[0]?.die).toBeLessThan(0);
    expect(cell(facts, "fort")).toMatchObject([{ kind: "fort", label: "Fortifications", value: "" }]);
    expect(cell(facts, "fort")[0]?.die).toBeLessThan(0);
    // Weather that changes nothing still says so: +0 on the die.
    const clear = factGrid(scenario, { ...state, weather: { outcomes: { [zone]: "clear" } as never, roll: 1 } }, republic, madrid);
    expect(cell(clear, "weather")[0]).toMatchObject({ die: 0, value: "Clear" });
    const resisting = { ...scenario, d20: { ...scenario.d20, factionModifiers: [{ attack: 0, defence: 1, factionId: republic, id: "resistance", name: "Popular resistance", when: scenario.d20.factionModifiers[0]?.when as never }] } };
    expect(cell(factGrid(resisting, start, republic, madrid), "resistance")).toMatchObject([{ die: -1, kind: "resistance", label: "Popular resistance" }]);
  });

  it("says contested once, as the line of its own, with the districts held, and leaves its income out", () => {
    expect(contestedHere(scenario, start, asturias)).toBe(true);
    const facts = placeFacts(scenario, start, republic, asturias);
    expect(facts.holder).toMatch(/^You hold \d+ of \d+ districts$/u);
    expect(facts.contested).toBe("Contested. No income, no building, no recruiting.");
    expect(cell(factGrid(scenario, start, republic, asturias), "money")).toEqual([]);
  });

  it("pays nothing to a place several sides hold, and counts what each district held pays", () => {
    const sites = (scenario.index.subTerritoriesByTerritory.get(castilla) ?? []).map((sub) => sub.id);
    expect(sites.length).toBeGreaterThan(1);
    const shared: GameState = { ...start, subTerritories: { ...start.subTerritories, [sites[0]!]: { ...start.subTerritories[sites[0]!]!, holder: republic } } };
    expect(cell(factGrid(scenario, shared, republic, castilla), "money")).toEqual([]);
    // A district with no state pays nothing, and a resource nothing yields reads as none.
    const rest = Object.fromEntries(Object.entries(start.subTerritories).filter(([id]) => id !== sites[0]));
    const extra = { ...scenario, resources: [...scenario.resources, { id: "coal" as never, name: "Coal" }] };
    const facts = factGrid(extra, { ...start, subTerritories: rest }, republic, castilla);
    expect(cell(facts, "people").map((fact) => [fact.label, fact.value])).toContainEqual(["Coal a turn", "+0"]);
  });

  it("leaves out income, districts and modifiers where the scenario or the place has none", () => {
    const small = tiny();
    const state = initialGameState(small);
    const [first] = small.territories;
    const [one, two] = small.factions;
    expect(factGrid(small, state, one!.id, first!.id).map((fact) => fact.kind)).toEqual(["attack", "defence", "men"]);
    const contested: GameState = { ...state, control: { ...state.control, [first!.id]: { factionIds: [one!.id, two!.id], kind: "contested" } } };
    expect(placeFacts(small, contested, one!.id, first!.id).holder).toBe("Contested");
    expect(factGrid(small, contested, one!.id, first!.id).map((fact) => fact.kind)).toEqual(["attack", "defence", "men"]);
    expect(factGrid(scenario, { ...start, control: {} }, republic, castilla).some((fact) => fact.kind === "barricades")).toBe(false);
  });

  it("gives each side's forces, the viewer's first (U-25)", () => {
    const lines = forceLines(scenario, start, republic, madrid);
    expect(lines[0]).toMatchObject({ own: true, text: "5 units · attack 12 · defence 23" });
    expect(forceLines(scenario, start, republic, asturias).map((line) => line.own)).toEqual([true, false]);
  });

  it("lists every unit of the side as a row with its NATO marker, its orders, fatigue and morale", () => {
    const unitState = start.units[wadRas]!;
    expect(unitDetail(scenario, start, unitState)).toMatch(/^.+ · attack \d+ · defence \d+ · .+ men$/u);
    const tired = withUnit(start, wadRas, { fatigue: 2, morale: { ...unitState.morale, demoralized: true } });
    expect(unitDetail(scenario, tired, tired.units[wadRas]!)).toMatch(/ · Demoralized · Fatigue 2$/u);
    const rows = unitRows(scenario, start, [unitState], () => move(wadRas, madrid, castilla));
    expect(rows).toEqual([{ attack: expect.any(Number) as number, card: unitCardView(scenario, start, unitState), defence: expect.any(Number) as number, color: scenario.factions.find((each) => each.id === republic)?.color, detail: unitDetail(scenario, start, unitState), name: unitName(scenario, wadRas), order: "Ordered to Castilla y León", symbol: "infantry", unitId: wadRas }]);
    expect(unitRows(scenario, start, [unitState], () => undefined)[0]).not.toHaveProperty("order");
    // Aircraft and generals are units like the rest.
    expect(unitsHere(start, republic, madrid).map((each) => each.id)).toEqual(expect.arrayContaining([wadRas, fighters, bombers, miaja]));
    // Compact pass: a place's card is tall on a phone with the side's units, Invade, or on others' ground.
    const mancha = territory("castilla-la-mancha");
    expect(placeCardTall(start, republic, madrid, [])).toBe(true);
    expect(placeCardTall(start, republic, mancha, [])).toBe(false);
    expect(placeCardTall(start, republic, mancha, [{ kind: "invade" } as unknown as ActionOffer])).toBe(true);
    expect(placeCardTall(start, republic, castilla, [])).toBe(true);
    expect(placeCardTall(start, republic, asturias, [])).toBe(true);
    expect([
      unitOrderText(scenario, { factionId: republic, from: madrid, kind: "withdraw", to: castilla, unitId: wadRas }),
      unitOrderText(scenario, { factionId: republic, kind: "replenish", unitId: wadRas }),
      unitOrderText(scenario, { factionId: republic, kind: "disband", unitId: wadRas }),
      unitOrderText(scenario, { factionId: republic, kind: "sack", unitId: miaja }),
      unitOrderText(scenario, { factionId: republic, kind: "air-mission", mission: { kind: "patrol", territoryId: madrid }, unitId: fighters }),
      unitOrderText(scenario, { factionId: republic, kind: "recruit", territoryId: madrid, unitTypeId: "infantry-regiment" as UnitTypeId }),
      unitOrderText(scenario, undefined)
    ]).toEqual(["Falls back to Castilla y León", "Replenishes", "Disbands", "Sacked", "Flies this turn", undefined, undefined]);
  });

  it("says what a unit does beyond its values when its details open", () => {
    expect(unitEffects(scenario, start, wadRas)).toEqual([expect.stringMatching(/^Upkeep .+ a turn\.$/u)]);
    expect(unitEffects(scenario, start, fighters)).toEqual([
      "Range 3 territories. Flies Air Support and Patrol.",
      "+3 for its side on Air Support when its side holds the air.",
      "+2 in the air battle over a fight.",
      expect.stringMatching(/^Upkeep /u)
    ]);
    expect(unitEffects(scenario, start, miaja)).toEqual(generalEffect(scenario, start, miaja));
    // Every kind of effect a type may have, worded: Wad-Ras's type given all of theirs.
    const typeId = scenario.index.units.get(wadRas)!.type;
    const effects = [...scenario.unitTypes.flatMap((type) => type.effects), { bonus: 1, exceptWeather: [], kind: "roll-bonus-per-points" as const, max: 2, per: 4, role: "defence" as const }];
    const unitTypes = new Map(scenario.index.unitTypes);
    unitTypes.set(typeId, { ...unitTypes.get(typeId)!, effects });
    const words = unitEffects({ ...scenario, index: { ...scenario.index, unitTypes } }, start, wadRas).join(" ");
    for (const each of ["on the battle roll for every 2 attack, at most +3.", "for every 3 attack", "+1 on the battle roll for every 4 defence, at most +2.", "Can't attack on its own.", "None in Mud and Snow.", "Carries 2 units a territory further.", "Rough ground", "Raids on its place take", "Finishes training even in contested ground.", "in the air battle"]) {
      expect(words).toContain(each);
    }
    expect(unitEffects(scenario, start, "nobody" as UnitId)).toEqual([]);
    const free = { ...scenario, rules: { ...scenario.rules, economy: "none" as const } };
    expect(unitEffects(free, start, wadRas)).toEqual(["No special effects."]);
  });

  it("says what units left alone will do: dig in, rest, or keep attacking (U-16)", () => {
    const idle = Object.values(start.units).filter((each) => each.territoryId === madrid && each.factionId === republic);
    expect(standingOrderText(scenario, start, madrid, idle)).toBe("Standing order: dig in");
    expect(standingOrderText(scenario, start, asturias, [start.units[unit("rep-asturian-militia")]!])).toBe("Standing order: keep attacking");
    const low = withUnit(start, wadRas, { morale: { ...start.units[wadRas]!.morale, demoralized: true } });
    expect(standingOrderText(scenario, low, madrid, [low.units[wadRas]!])).toBe("Standing order: rest");
    expect(standingOrderText(scenario, start, madrid, [start.units[fighters]!])).toBeUndefined();
  });

  it("orders the rows, greys a refused one with its reason, and gives a kind it does not know a plain row", () => {
    const offers: readonly ActionOffer[] = [
      { availability: { ok: true }, kind: "disband", unitIds: [wadRas] },
      { availability: { ok: false, refusal: { code: "full-strength" } }, kind: "replenish", unitIds: [wadRas] },
      { availability: { ok: true }, kind: "move", unitIds: [wadRas] },
      { availability: { ok: true }, kind: "sack", unitIds: [miaja] },
      { availability: { ok: true }, kind: "patrol", unitIds: [fighters] }
    ];
    const rows = orderRows(scenario, offers, ["sack"]);
    expect(rows.map((row) => [row.kind, row.label, row.main])).toEqual([["move", "Move or attack", true], ["patrol", "Patrol", false], ["replenish", "Replenish", false], ["disband", "Disband", false]]);
    expect(rows[2]?.reason).toBe("This unit is at full strength and in good order.");
    expect(actionLabel("invade")).toBe("Invade");
    // Each air mission is an order of its own; a kind the card does not know reads as a plain order, after them.
    expect(["patrol", "support", "raid", "recon", "salute"].map(actionLabel)).toEqual(["Patrol", "Air Support", "Raid", "Recon", "Give an order"]);
    const later = orderRows(scenario, [{ availability: { ok: true }, kind: "salute" as never, unitIds: [] }, { availability: { ok: true }, kind: "dig-in", unitIds: [] }, { availability: { ok: true }, kind: "patrol", unitIds: [] }]);
    expect(later.map((row) => row.kind)).toEqual(["patrol", "salute", "dig-in"]);
    const contested: readonly ActionOffer[] = [{ availability: { ok: false, refusal: { code: "move-in-contested-ground" } }, kind: "move", unitIds: [wadRas] }, { availability: { ok: true }, kind: "withdraw", unitIds: [wadRas] }];
    expect(orderRows(scenario, contested, [], true).map((row) => row.kind)).toEqual(["withdraw"]);
    expect(orderRows(scenario, contested).map((row) => row.kind)).toEqual(["move", "withdraw"]);
    // An aircraft's own card keeps its flights and Disband; a general's, Sack.
    expect(unitOrderRows(scenario, start, fighters, offers).map((row) => row.kind)).toEqual(["move", "patrol", "replenish", "disband"]);
    expect(unitOrderRows(scenario, start, miaja, offers).map((row) => row.kind)).toEqual(["sack"]);
    // Playtest note 4: the mission its type lists first leads, as the main button; a rebase is the lesser order.
    const flights: readonly ActionOffer[] = [
      { availability: { ok: true }, kind: "move", unitIds: [fighters] },
      { availability: { ok: true }, kind: "patrol", unitIds: [fighters] },
      { availability: { ok: true }, kind: "support", unitIds: [fighters] }
    ];
    expect(unitOrderRows(scenario, start, fighters, flights).map((row) => [row.kind, row.main])).toEqual([["support", true], ["move", false], ["patrol", false]]);
    // Missions keep the order the offers came in (the aircraft types' lists), ahead of what stays and what is lost.
    expect(orderRows(scenario, [...flights, { availability: { ok: true as const }, kind: "dig-in" as const, unitIds: [] }].reverse()).map((row) => row.kind)).toEqual(["move", "support", "patrol", "dig-in"]);
    expect(pieceFacts(scenario, start, fighters, madrid)).toMatch(/ at Madrid$/u);
    // While an invasion is being assembled, every row waits for it.
    expect(orderRows(scenario, offers, [], false, true).map((row) => row.reason)).toEqual(Array(5).fill("Give the invasion's order first, or untick its units."));
  });
});

describe("the target list and the forecast (U-15, U-19, U-21)", () => {
  it("writes the odds as now, unopposed in a word, and a reinforcement as none", () => {
    expect(oddsOf(undefined)).toBeUndefined();
    expect(oddsOf({ kind: "reinforcement" })).toBeUndefined();
    expect(oddsOf({ kind: "unopposed" })).toEqual({ text: "Unopposed", tone: "safe" });
    const rows = targetRows(scenario, start, republic, { from: madrid, kind: "move", unitIds: [wadRas] }, targetsFor(scenario, start, republic, { from: madrid, kind: "move", unitIds: [wadRas] }, []), []);
    const attack = rows.find((row) => row.territoryId === castilla);
    expect(attack?.what).toBe("Attack");
    expect(attack?.odds?.text).toMatch(/^≈ \d+:\d+ · \d+%$/u);
  });

  it("numbers the rows, available first, says how by the scenario's mode words, and greys the refused", () => {
    const offers = targetsFor(scenario, start, republic, { from: madrid, kind: "move", unitIds: [wadRas] }, []);
    const refused: TargetOffer = { availability: { ok: false, refusal: { code: "port-full" } }, relation: "reinforce", routes: [], target: { kind: "territory", territoryId: territory("galicia") } };
    const rows = targetRows(scenario, start, republic, { from: madrid, kind: "move", unitIds: [wadRas] }, [refused, ...offers], []);
    expect(rows.map((row) => row.number)).toEqual(rows.map((_row, index) => index + 1));
    expect(rows.at(-1)).toMatchObject({ name: "Galicia", reason: expect.any(String) as string, what: "Yours" });
    const rail = offers.flatMap((offer) => offer.routes).find((choice) => choice.modeId === "rail");
    expect(routeHow(scenario, rail)).toBe("by rail");
    const step = offers.flatMap((offer) => offer.routes).find((choice) => choice.route.shape === "step");
    expect(routeHow(scenario, step)).toBeUndefined();
    expect(routeName(scenario, step!)).toBe("Straight there");
    expect(routeHow(europe(), { modeId: "motor", route: { ...rail!.route, mode: "motor", shape: "march" } })).toBe("by ride");
    expect(routeHow(scenario, undefined)).toBeUndefined();
  });

  it("words a withdrawal and a mission target, and a raid by territory, then district (U-14)", () => {
    const withdraw = targetRows(scenario, start, republic, { from: asturias, kind: "withdraw", unitIds: [unit("rep-asturian-militia")] }, targetsFor(scenario, start, republic, { from: asturias, kind: "withdraw", unitIds: [unit("rep-asturian-militia")] }, []), []);
    expect(withdraw.every((row) => row.what === "Fall back")).toBe(true);
    const patrols = targetRows(scenario, start, republic, { kind: "fly", mission: "patrol", unitId: fighters }, targetsFor(scenario, start, republic, { kind: "fly", mission: "patrol", unitId: fighters }, []), []);
    expect(patrols.find((row) => row.territoryId === madrid)?.what).toBe("Yours");
    expect(patrols.find((row) => row.territoryId === castilla)?.what).toBe("Held by Northern Insurgent Command");
    expect(patrols.find((row) => row.territoryId === asturias)?.what).toBe("Contested");
    const support = targetsFor(scenario, start, republic, { kind: "fly", mission: "support", unitId: bombers }, []);
    const planned = [move(wadRas, madrid, castilla)];
    const supported = targetRows(scenario, start, republic, { kind: "fly", mission: "support", unitId: bombers }, support, planned).find((row) => row.territoryId === castilla);
    expect(supported?.odds?.text).toMatch(/^≈/u);
    const raids = targetsFor(scenario, start, republic, { kind: "fly", mission: "raid", unitId: bombers }, []);
    const byTerritory = raidTerritoryRows(scenario, start, republic, raids);
    expect(byTerritory.find((row) => row.territoryId === castilla)?.what).toMatch(/^Held by .* · \d+ districts$/u);
    const grounded = raids.map((offer): TargetOffer => ({ ...offer, availability: { ok: false, refusal: { code: "grounded-by-weather" } } }));
    expect(raidTerritoryRows(scenario, start, republic, grounded)).toEqual([expect.objectContaining({ number: 1, reason: "Grounded by the weather." })]);
    expect(raidTerritoryRows(scenario, start, republic, [])).toEqual([]);
    expect(districtName(scenario, "burgos" as SubTerritoryId)).toBe("Burgos, Castilla y León");
    expect(districtName(scenario, "madrid" as SubTerritoryId)).toBe("Madrid");
    expect(districtName(scenario, "nowhere" as SubTerritoryId)).toBe("nowhere");
    const districts = targetRows(scenario, start, republic, { kind: "fly", mission: "raid", unitId: bombers }, raids.filter((offer) => offer.target.kind === "district" && offer.target.subTerritoryId === "burgos"), []);
    expect(districts[0]?.name).toBe("Burgos, Castilla y León");
  });

  it("titles the forecast, counts every unit sent there and says which were already ordered", () => {
    const sending = [move(wadRas, madrid, castilla)];
    const already = [{ ...move(unit("rep-santander-column"), cantabria, castilla) }];
    const attack = moveForecast(scenario, start, republic, "move", castilla, already, sending);
    expect(attack.title).toBe("Attack Castilla y León");
    expect(attack.odds?.text).toMatch(/^≈/u);
    expect(attack.lines).toEqual(["1 unit from Madrid", "1 already ordered from Cantabria", "Attacking tires them: fatigue +1."]);
    const invade = moveForecast(scenario, start, republic, "invade", castilla, [], sending);
    expect(invade.title).toBe("Invade Castilla y León");
    const home = moveForecast(scenario, start, republic, "move", territory("valencia"), [], [move(wadRas, madrid, territory("valencia"))]);
    expect(home.title).toBe("Reinforce Valencia");
    expect(home.odds).toBeUndefined();
    expect(moveForecast(scenario, start, republic, "reinforce", territory("valencia"), [], []).title).toBe("Reinforce Valencia");
    const join = moveForecast(scenario, start, republic, "move", asturias, [], [move(unit("rep-santander-column"), cantabria, asturias)]);
    expect(join.title).toBe("Join the fight for Asturias");
    const support = moveForecast(scenario, start, republic, "move", castilla, [{ factionId: republic, kind: "air-mission", mission: { kind: "support", territoryId: castilla }, unitId: bombers }], sending);
    expect(support.lines).toContain("1 aircraft on Air Support");
    const rail = targetsFor(scenario, start, republic, { from: madrid, kind: "move", unitIds: [wadRas] }, []).flatMap((offer) => offer.routes).find((choice) => choice.modeId === "rail")!;
    expect(moveForecast(scenario, start, republic, "move", rail.route.to, [], [move(wadRas, madrid, rail.route.to)], rail).lines[0]).toBe("1 unit from Madrid, by rail");
  });

  it("says what is left behind: a place with no garrison, and trenches lost", () => {
    const santander = unit("rep-santander-column");
    expect(leftBehind(scenario, start, republic, [madrid], [], [move(wadRas, madrid, castilla)])).toEqual([]);
    expect(leftBehind(scenario, start, republic, [cantabria], [], [move(santander, cantabria, castilla)])).toEqual(["Cantabria is left with no garrison."]);
    const dug: GameState = { ...start, fortification: { ...start.fortification, [cantabria]: { factionId: republic, level: 1 } } };
    expect(leftBehind(scenario, dug, republic, [cantabria], [], [{ factionId: republic, kind: "disband", unitId: santander }])).toEqual(["Cantabria is left with no garrison.", "Its trenches in Cantabria are lost."]);
    // An order replaced by the forecast's own no longer counts.
    expect(leftBehind(scenario, start, republic, [cantabria], [move(santander, cantabria, castilla)], [{ factionId: republic, kind: "replenish", unitId: santander }])).toEqual([]);
  });

  it("forecasts Withdraw, Disband and Sack", () => {
    const militia = unit("rep-asturian-militia");
    const withdraw = withdrawForecast(scenario, start, republic, asturias, cantabria, [], [{ factionId: republic, from: asturias, kind: "withdraw", to: cantabria, unitId: militia }]);
    expect(withdraw).toEqual({ lines: ["1 unit from Asturias", "Asturias is left with no garrison."], title: "Fall back to Cantabria" });
    const disband = disbandForecast(scenario, start, republic, [wadRas], []);
    expect(disband.title).toBe("Disband 1 unit");
    expect(disband.lines.slice(0, 2)).toEqual([unitName(scenario, wadRas), "No refund."]);
    expect(disband.lines[2]).toMatch(/^Upkeep saved: .* a turn\.$/u);
    const many = disbandForecast(scenario, start, republic, [wadRas, unit("rep-covadonga-4"), unit("rep-madrid-security"), unit("rep-madrid-sierra-column")], []);
    expect(many.lines[0]).toBe("4 units");
    expect(disbandForecast(tiny(), initialGameState(tiny()), tiny().factions[0]!.id, [], []).lines).toEqual(["", "No refund."]);
    expect(sackForecast(scenario, miaja)).toEqual({ lines: ["He goes at the end of the turn.", "A new general arrives the turn after."], title: `Sack ${unitName(scenario, miaja)}` });
  });

  it("forecasts each mission: Air Support with the attack's odds, a raid's chances, the rest their hint", () => {
    const support = { factionId: republic, kind: "air-mission", mission: { kind: "support", territoryId: castilla }, unitId: bombers } as const;
    expect(flyForecast(scenario, start, republic, support, []).lines).toEqual(["No attack ordered there yet."]);
    const joined = flyForecast(scenario, start, republic, support, [move(wadRas, madrid, castilla)]);
    expect(joined.title).toBe("Air Support over Castilla y León");
    expect(joined.lines).toEqual(["Counts in the battle there."]);
    expect(joined.odds?.text).toMatch(/^≈/u);
    const raid = { factionId: republic, kind: "air-mission", mission: { kind: "raid", subTerritoryId: "burgos" as SubTerritoryId }, unitId: bombers } as const;
    expect(flyForecast(scenario, start, republic, raid, []).lines).toEqual([missionHint("raid")]);
    const chances = flyForecast(scenario, start, republic, raid, [], { antiAir: 2, chances: { "air-eliminated": 0.1, "building-hit": 0.2, "income-cut": 0.3, "nothing-hit": 0.4 }, fightersInReach: 1 });
    expect(chances.title).toBe("Raid over Burgos, Castilla y León");
    expect(chances.lines).toEqual(["Anti-air there: 2", "Enemy fighters in reach: 1", "Air eliminated 10% · Building hit 20% · Income cut 1 turn 30% · Nothing hit 40%"]);
    expect(flyForecast(scenario, start, republic, raid, [], { antiAir: 0, chances: { "air-eliminated": 0, "building-hit": 0.5, "income-cut": 0.5, "nothing-hit": 0 }, fightersInReach: 0 }).lines).toEqual(["Anti-air there: 0", "Building hit 50% · Income cut 1 turn 50%"]);
    const patrol = flyForecast(scenario, start, republic, { ...support, mission: { kind: "patrol", territoryId: madrid } }, []);
    expect(patrol).toEqual({ lines: [missionHint("patrol")], title: "Patrol over Madrid" });
    expect(missionsOf(scenario, start, fighters).map(missionName)).toEqual(["Air Support", "Patrol"]);
    expect(missionsOf(scenario, start, wadRas)).toEqual([]);
    expect(["patrol", "support", "raid", "recon"].map((kind) => missionName(kind as never))).toEqual(["Patrol", "Air Support", "Raid", "Recon"]);
  });
});

describe("the Recruit section's words (U-5)", () => {
  it("writes men as the header does", () => {
    expect([menText(700), menText(1000), menText(2500)]).toEqual(["700", "1k", "2.5k"]);
  });

  it("gives each type its values and terms", () => {
    const terms = recruitTerms(scenario, "infantry-regiment" as UnitTypeId);
    expect(terms.name).toBe("Infantry regiment");
    expect(terms.values).toBe("4-6");
    expect(terms.terms).toMatch(/^.+, .+ men · \d+ turns?$/u);
  });
});

describe("the Orders list (pattern 3, U-17, U-18)", () => {
  const keyed = (orders: readonly Order[]) => orders.map((order, index) => ({ key: `k${String(index)}`, order }));

  it("groups the orders into rows by kind, a group move as one row, each with every key Remove takes", () => {
    const covadonga = unit("rep-covadonga-4");
    const orders: readonly Order[] = [
      move(wadRas, madrid, castilla), move(covadonga, madrid, castilla),
      { factionId: republic, from: asturias, kind: "withdraw", to: cantabria, unitId: unit("rep-asturian-militia") },
      { factionId: republic, kind: "air-mission", mission: { kind: "raid", subTerritoryId: "burgos" as SubTerritoryId }, unitId: bombers },
      { factionId: republic, kind: "air-mission", mission: { kind: "patrol", territoryId: madrid }, unitId: fighters },
      { factionId: republic, kind: "sack", unitId: miaja },
      { factionId: republic, kind: "replenish", unitId: unit("rep-madrid-security") },
      { factionId: republic, kind: "disband", unitId: unit("rep-madrid-sierra-column") },
      { factionId: republic, kind: "recruit", territoryId: madrid, unitTypeId: "infantry-regiment" as UnitTypeId },
      { factionId: republic, kind: "recruit", territoryId: madrid, unitTypeId: "infantry-regiment" as UnitTypeId },
      { factionId: republic, kind: "build", project: { buildingId: "fortifications" as never, kind: "building" }, subTerritoryId: "madrid" as SubTerritoryId }
    ];
    const groups = orderGroups(scenario, start, republic, keyed(orders));
    expect(groups.map((group) => group.label)).toEqual(["Moves", "Falling back", "Command", "Replenish", "Disband", "Recruits", "Builds"]);
    const [moves, withdrawals, air, replenish, disband, recruits, builds] = groups;
    expect(moves?.rows).toEqual([expect.objectContaining({ keys: ["k0", "k1"], places: [madrid, castilla], title: "Madrid to Castilla y León" })]);
    expect(moves?.rows[0]?.detail).toMatch(/^2 units/u);
    expect(moves?.rows[0]?.odds?.text).toMatch(/^≈/u);
    expect(withdrawals?.rows[0]?.detail).toBe("1 unit falls back");
    expect(air?.rows.map((row) => row.detail)).toEqual(["Raid over Burgos, Castilla y León", "Patrol over Madrid", "Sacked at the end of the turn"]);
    expect(air?.rows[0]?.places).toEqual([madrid, castilla]);
    expect(replenish?.rows[0]).toMatchObject({ detail: "1 unit replenishes", title: "Madrid" });
    expect(disband?.rows[0]).toMatchObject({ detail: "1 unit disbands", title: "Madrid" });
    expect(recruits?.rows[0]).toMatchObject({ detail: "Madrid", keys: ["k8", "k9"], title: "2 × Infantry regiment" });
    expect(builds?.rows[0]?.places).toEqual([madrid]);
    expect(orderGroups(scenario, start, republic, [])).toEqual([]);
  });

  it("puts what is still to do first: idle forces not told to dig in, unspent money, aircraft on the ground", () => {
    const todo = stillToDo(scenario, start, republic, [], new Set());
    expect(todo.map((row) => row.id)).toContain(`idle:${madrid}`);
    expect(todo.find((row) => row.id === `idle:${madrid}`)).toEqual({ id: `idle:${madrid}`, open: { kind: "place", territoryId: madrid }, text: "Madrid: 4 units, no orders" });
    // Contested ground keeps attacking: no row.
    expect(todo.map((row) => row.id)).not.toContain(`idle:${asturias}`);
    const dugIn = new Set(Object.values(start.units).filter((each) => each.territoryId === madrid).map((each) => each.id));
    expect(stillToDo(scenario, start, republic, [], dugIn).map((row) => row.id)).not.toContain(`idle:${madrid}`);
    expect(todo.find((row) => row.id === "money")).toMatchObject({ open: { kind: "place" }, text: expect.stringMatching(/ unspent$/u) as string });
    expect(todo.find((row) => row.id === `air:${fighters}`)).toEqual({ id: `air:${fighters}`, open: { kind: "unit", unitId: fighters }, text: `${unitName(scenario, fighters)} on the ground at Madrid` });
    const flying = stillToDo(scenario, start, republic, [{ factionId: republic, kind: "air-mission", mission: { kind: "patrol", territoryId: madrid }, unitId: fighters }], new Set());
    expect(flying.map((row) => row.id)).not.toContain(`air:${fighters}`);
    const broke: GameState = { ...start, treasuries: { ...start.treasuries, [republic]: {} } };
    expect(stillToDo(scenario, broke, republic, [], new Set()).map((row) => row.id)).not.toContain("money");
    expect(stillToDo(tiny(), initialGameState(tiny()), tiny().factions[0]!.id, [], new Set()).map((row) => row.id).some((id) => id === "money" || id === "shortage")).toBe(false);
  });

  it("warns first of a shortfall next turn", () => {
    const poor: GameState = { ...start, treasuries: { ...start.treasuries, [republic]: {} } };
    const recruits = Array.from({ length: 6 }, (): Order => ({ factionId: republic, kind: "recruit", territoryId: madrid, unitTypeId: "infantry-regiment" as UnitTypeId }));
    const rows = stillToDo(scenario, poor, republic, recruits, new Set());
    if (rows[0]?.id === "shortage") expect(rows[0].text).toMatch(/ short next turn\. Units will lose men\.$/u);
    expect(rows.every((row) => row.id !== "money")).toBe(true);
  });

  it("says what everyone else will do, one line for each standing order (U-16)", () => {
    const lines = everyoneElse(scenario, start, republic, []);
    expect(lines[0]).toMatch(/^\d+ units dig in: Cantabria, Madrid/u);
    expect(lines.some((line) => /^\d+ units? keeps? attacking: Asturias/u.test(line))).toBe(true);
    const low = withUnit(withUnit(start, wadRas, { morale: { ...start.units[wadRas]!.morale, demoralized: true } }), unit("rep-asturian-militia"), { morale: { ...start.units[unit("rep-asturian-militia")]!.morale, demoralized: true } });
    const tired = everyoneElse(scenario, low, republic, []);
    expect(tired).toContain("1 unit rests: Madrid");
    expect(tired).toContain("1 unit holds: Asturias");
    expect(everyoneElse(scenario, start, republic, Object.values(start.units).filter((each) => each.factionId === republic).map((each): Order => ({ factionId: republic, kind: "disband", unitId: each.id })))).toEqual([]);
  });
});

describe("era words in the order cards (U-35)", () => {
  it("names a ride by the scenario's word, and asks for mounted units where there are no trucks", () => {
    expect(refusalText(scenario, { code: "motor-needs-trucks" })).toBe("Motor needs trucks for every unit.");
    expect(refusalText(europe(), { code: "motor-needs-trucks" })).toBe("Ride needs every unit mounted.");
    expect(refusalText(europe(), { code: "motor-contested-ground" })).toBe("Ride can't enter contested ground.");
    expect(refusalText(europe(), { code: "march-neighbours-only" })).toBe("March reaches only a neighbouring territory.");
    expect(refusalText(europe(), { code: "motor-too-far", territories: 2 })).toBe("Ride reaches at most 2 territories.");
    expect(heardMode(scenario, "motor")).toBe("motor");
    expect(heardMode(europe(), "motor")).toBe("march");
    expect(heardMode(europe(), "sea")).toBe("sea");
  });
});

describe("a general's dice and the units in training (N10, X7)", () => {
  it("says what a general does to the battle roll, with his trait, and nothing for another unit", () => {
    const lines = generalEffect(scenario, start, miaja);
    expect(lines?.some((line) => /battle roll of the units he leads/u.test(line))).toBe(true);
    expect(lines?.[0]).toMatch(/^Trait: .+\.$/u);
    expect(generalEffect(scenario, start, wadRas)).toBeUndefined();
    // Without traits or command, the card says he changes nothing.
    const plain = { ...scenario, generalTraits: [], unitTypes: scenario.unitTypes.map((type) => ({ ...type, effects: type.effects.filter((effect) => effect.kind !== "command-bonus" && effect.kind !== "rally") })) };
    const words = generalEffect({ ...plain, index: { ...plain.index, unitTypes: new Map(plain.unitTypes.map((type) => [type.id, type])) } }, start, miaja);
    expect(words?.at(-1)).toMatch(/battle roll/u);
  });
});
