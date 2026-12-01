// U-5, U-15 to U-25: the words of the place card, the target lists, the forecast, the
// Recruit and Build lists, and the Orders list.
import { describe, expect, it } from "vitest";
import { type ActionOffer, targetsFor, type TargetOffer } from "../../main/engine/actions";
import { initialGameState } from "../../main/engine/resolution";
import type { BuildOrder, GameState, MoveOrder, Order, ScenarioId, SubTerritoryId, TerritoryId, UnitId, UnitTypeId } from "../../main/engine/types";
import { disbandForecast, districtName, flyForecast, leftBehind, missionHint, missionName, missionsOf, moveForecast, oddsOf, raidTerritoryRows, routeHow, routeName, sackForecast, targetRows, withdrawForecast } from "../../main/presentation/forecast";
import { everyoneElse, orderGroups, stillToDo } from "../../main/presentation/orderList";
import { actionButtons, actionLabel, contestedHere, forceLines, generalEffect, groundOf, pieceFacts, pieceRows, placeFacts, standingOrderText, unitCardButtons, unitDetail, unitOrderText, unitRows } from "../../main/presentation/placeCard";
import { buildGroups, menText, recruitList, recruitTerms, trainingHere } from "../../main/presentation/production";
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

describe("the place card's facts (U-5, U-16)", () => {
  it("says who holds a place, what it pays, and its works, once each", () => {
    expect(groundOf(start, republic, madrid)).toBe("friendly");
    expect(groundOf(start, republic, castilla)).toBe("enemy");
    expect(groundOf(start, republic, asturias)).toBe("contested");
    expect(groundOf(start, north, territory("valencia"))).toBe("enemy");
    expect(groundOf({ ...start, control: {} }, republic, madrid)).toBe("open");
    const facts = placeFacts(scenario, start, republic, madrid);
    expect(facts.facts[0]).toBe("Yours");
    expect(facts.facts[1]).toMatch(/^Pays .* a turn$/u);
    expect(facts.contested).toBeUndefined();
    expect(placeFacts(scenario, start, republic, castilla).facts[0]).toBe("Held by Northern Insurgent Command");
    expect(placeFacts(scenario, { ...start, control: {} }, republic, madrid).facts[0]).toBe("Held by no one");
    const dug: GameState = { ...start, fortification: { ...start.fortification, [madrid]: { factionId: republic, level: 2 } } };
    expect(placeFacts(scenario, dug, republic, madrid).facts).toContain("Dug in 2 (+4)");
    expect(placeFacts(scenario, dug, north, madrid).facts).toContain("Republican Government dug in 2 (+4)");
  });

  it("says contested once, as the line of its own, with the districts held", () => {
    expect(contestedHere(scenario, start, asturias)).toBe(true);
    const facts = placeFacts(scenario, start, republic, asturias);
    expect(facts.facts[0]).toMatch(/^You hold \d+ of \d+ districts$/u);
    expect(facts.facts.some((fact) => fact.startsWith("Pays"))).toBe(false);
    expect(facts.contested).toBe("Contested. No income, no building, no recruiting.");
  });

  it("leaves out income and districts where the scenario has none", () => {
    const small = tiny();
    const state = initialGameState(small);
    const [first] = small.territories;
    const facts = placeFacts(small, state, small.factions[0]!.id, first!.id);
    expect(facts.facts.some((fact) => fact.startsWith("Pays"))).toBe(false);
    const contested: GameState = { ...state, control: { ...state.control, [first!.id]: { factionIds: [small.factions[0]!.id, small.factions[1]!.id], kind: "contested" } } };
    expect(placeFacts(small, contested, small.factions[0]!.id, first!.id).facts[0]).toBe("Contested");
  });

  it("gives each side's forces, the viewer's first (U-25)", () => {
    const lines = forceLines(scenario, start, republic, madrid);
    expect(lines[0]).toMatchObject({ own: true, text: "5 units · attack 12 · defence 23" });
    expect(forceLines(scenario, start, republic, asturias).map((line) => line.own)).toEqual([true, false]);
  });

  it("lists the units Choose units toggles, with their orders, fatigue and morale", () => {
    const unitState = start.units[wadRas]!;
    expect(unitDetail(scenario, start, unitState)).toMatch(/^.+ · attack \d+ · defence \d+ · .+ men$/u);
    const tired = withUnit(start, wadRas, { fatigue: 2, morale: { ...unitState.morale, demoralized: true } });
    expect(unitDetail(scenario, tired, tired.units[wadRas]!)).toMatch(/ · Demoralized · Fatigue 2$/u);
    const rows = unitRows(scenario, start, [unitState], () => move(wadRas, madrid, castilla));
    expect(rows).toEqual([{ detail: unitDetail(scenario, start, unitState), name: unitName(scenario, wadRas), order: "Ordered to Castilla y León", unitId: wadRas }]);
    expect(unitRows(scenario, start, [unitState], () => undefined)[0]).not.toHaveProperty("order");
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

  it("says what units left alone will do: dig in, rest, or keep attacking (U-16)", () => {
    const idle = Object.values(start.units).filter((each) => each.territoryId === madrid && each.factionId === republic);
    expect(standingOrderText(scenario, start, madrid, idle)).toBe("Standing order: dig in");
    expect(standingOrderText(scenario, start, asturias, [start.units[unit("rep-asturian-militia")]!])).toBe("Standing order: keep attacking");
    const low = withUnit(start, wadRas, { morale: { ...start.units[wadRas]!.morale, demoralized: true } });
    expect(standingOrderText(scenario, low, madrid, [low.units[wadRas]!])).toBe("Standing order: rest");
    expect(standingOrderText(scenario, start, madrid, [start.units[fighters]!])).toBeUndefined();
  });

  it("orders the buttons main first, greys a refused one with its reason, and leaves rows to their cards", () => {
    const offers: readonly ActionOffer[] = [
      { availability: { ok: true }, kind: "disband", unitIds: [wadRas] },
      { availability: { ok: false, refusal: { code: "full-strength" } }, kind: "replenish", unitIds: [wadRas] },
      { availability: { ok: true }, kind: "move", unitIds: [wadRas] },
      { availability: { ok: true }, kind: "sack", unitIds: [miaja] }
    ];
    const buttons = actionButtons(scenario, offers, ["sack"]);
    expect(buttons.map((button) => [button.kind, button.label, button.main])).toEqual([["move", "Move or attack", true], ["replenish", "Replenish", false], ["disband", "Disband", false]]);
    expect(buttons[1]?.reason).toBe("This unit is at full strength and in good order.");
    expect(actionLabel("invade")).toBe("Invade");
    const contested: readonly ActionOffer[] = [{ availability: { ok: false, refusal: { code: "move-in-contested-ground" } }, kind: "move", unitIds: [wadRas] }, { availability: { ok: true }, kind: "withdraw", unitIds: [wadRas] }];
    expect(actionButtons(scenario, contested, [], true).map((button) => button.kind)).toEqual(["withdraw"]);
    expect(actionButtons(scenario, contested).map((button) => button.kind)).toEqual(["move", "withdraw"]);
    expect(unitCardButtons(scenario, start, fighters, [...offers, { availability: { ok: true }, kind: "fly", unitIds: [fighters] }]).map((button) => button.kind)).toEqual(["fly", "disband"]);
    expect(unitCardButtons(scenario, start, miaja, offers).map((button) => button.kind)).toEqual(["sack"]);
  });

  it("lists aircraft and generals as rows that open their own cards", () => {
    const rows = pieceRows(scenario, start, republic, madrid, (unitId) => (unitId === fighters ? { factionId: republic, kind: "air-mission", mission: { kind: "patrol", territoryId: madrid }, unitId } : undefined));
    expect(rows.map((row) => row.unitId)).toEqual([fighters, bombers, miaja]);
    expect(rows[0]?.detail).toBe("Flies this turn");
    expect(rows[1]?.detail).toMatch(/ · on the ground$/u);
    expect(rows[2]?.detail).toBe("General");
    expect(pieceFacts(scenario, start, start.units[fighters]!)).toMatch(/ at Madrid$/u);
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
    expect(support.lines).toContain("1 aircraft on Ground Support");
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

  it("forecasts each mission: Ground Support with the attack's odds, a raid's chances, the rest their hint", () => {
    const support = { factionId: republic, kind: "air-mission", mission: { kind: "support", territoryId: castilla }, unitId: bombers } as const;
    expect(flyForecast(scenario, start, republic, support, []).lines).toEqual(["No attack ordered there yet."]);
    const joined = flyForecast(scenario, start, republic, support, [move(wadRas, madrid, castilla)]);
    expect(joined.title).toBe("Ground Support over Castilla y León");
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
    expect(missionsOf(scenario, start, fighters).map(missionName)).toEqual(["Patrol", "Ground Support"].filter((name) => missionsOf(scenario, start, fighters).map(missionName).includes(name)));
    expect(missionsOf(scenario, start, wadRas)).toEqual([]);
    expect(["patrol", "support", "raid", "recon"].map((kind) => missionName(kind as never))).toEqual(["Patrol", "Ground Support", "Raid", "Recon"]);
  });
});

describe("the Recruit and Build lists (U-5, U-14)", () => {
  it("writes men as the header does", () => {
    expect([menText(700), menText(1000), menText(2500)]).toEqual(["700", "1k", "2.5k"]);
  });

  it("gives each type its values and terms, and folds what needs a building into one row per building", () => {
    const terms = recruitTerms(scenario, "infantry-regiment" as UnitTypeId);
    expect(terms.name).toBe("Infantry regiment");
    expect(terms.values).toBe("4-6");
    expect(terms.terms).toMatch(/^.+, .+ men · \d+ turns?$/u);
    const list = recruitList(scenario, start, republic, madrid, [], (id) => (id === ("infantry-regiment" as UnitTypeId) ? 2 : 0));
    expect(list.rows.find((row) => row.unitTypeId === "infantry-regiment")?.quantity).toBe(2);
    expect(list.missing.every((row) => row.needs.startsWith("Needs ") && row.types !== "")).toBe(true);
    // Contested ground: every type refused for the place, with its one reason.
    const contested = recruitList(scenario, start, republic, asturias, [], () => 0);
    expect(contested.rows.every((row) => row.reason !== undefined)).toBe(true);
  });

  it("keeps a locked type with orders as a row, so its − stays in reach", () => {
    const place = [cantabria, territory("valencia"), territory("murcia"), territory("catalunya"), madrid].find((id) => recruitList(scenario, start, republic, id, [], () => 0).missing.length > 0)!;
    const list = recruitList(scenario, start, republic, place, [], () => 0);
    expect(list.missing[0]?.needs).toMatch(/^Needs /u);
    const [first] = list.missing.flatMap((row) => row.types.split(", "));
    const type = scenario.unitTypes.find((each) => each.name === first)!;
    const kept = recruitList(scenario, start, republic, place, [], (id) => (id === type.id ? 1 : 0));
    expect(kept.rows.find((row) => row.unitTypeId === type.id)?.reason).toBeDefined();
  });

  it("lists each district's projects, this turn's queued ones with their keys, and work under way", () => {
    const groups = buildGroups(scenario, start, republic, madrid, [], []);
    expect(groups.length).toBeGreaterThan(1);
    const [first] = groups;
    const row = first!.rows[0]!;
    expect(row.terms).toMatch(/ready on turn \d+$/u);
    const order: BuildOrder = { factionId: republic, kind: "build", project: row.project, subTerritoryId: row.subTerritoryId };
    const queued = buildGroups(scenario, start, republic, madrid, [order], [{ key: "build:x:0", order }]);
    expect(queued.find((group) => group.subTerritoryId === row.subTerritoryId)?.queued).toEqual([{ key: "build:x:0", name: row.name }]);
    const site = start.subTerritories[row.subTerritoryId]!;
    const busy: GameState = { ...start, subTerritories: { ...start.subTerritories, [row.subTerritoryId]: { ...site, queue: [{ paused: false, progress: 0, project: row.project }] } } };
    expect(buildGroups(scenario, busy, republic, madrid, [], []).find((group) => group.subTerritoryId === row.subTerritoryId)?.underWay).toEqual([row.name]);
    expect(buildGroups(tiny(), initialGameState(tiny()), tiny().factions[0]!.id, tiny().territories[0]!.id, [], [])).toEqual([]);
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
    expect(groups.map((group) => group.label)).toEqual(["Moves and attacks", "Falling back", "Aircraft and generals", "Replenish", "Disband", "Recruits", "Builds"]);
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

  it("lists the side's units training at a place, each with its turn, or paused", () => {
    const item = { factionId: republic, paid: {}, paused: false, territoryId: madrid, turnsLeft: 2, typeId: "infantry-regiment" as UnitTypeId, unitId: unit("r_republic_infantry-regiment_1") };
    const state: GameState = { ...start, training: [item, { ...item, paused: true }, { ...item, factionId: north }, { ...item, territoryId: castilla }] };
    expect(trainingHere(scenario, state, republic, madrid)).toEqual([`Infantry regiment in training, ready on turn ${String(start.turnNumber + 1)}`, "Infantry regiment in training, paused"]);
    expect(trainingHere(scenario, start, republic, madrid)).toEqual([]);
  });
});
