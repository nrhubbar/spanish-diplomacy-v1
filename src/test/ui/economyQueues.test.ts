import { describe, expect, it } from "vitest";
import { replenishProblem } from "../../main/engine/recruitment/rules";
import { initialGameState } from "../../main/engine/resolution";
import type { BuildingId, BuildOrder, BuildProject, GameState, RecruitOrder, Scenario, SubTerritoryId, TerritoryId, UnitState, UnitTypeId } from "../../main/engine/types";
import { ledgersFor } from "../../main/presentation/ledger";
import { armyIn, faction, spain, territory } from "../support";
import { pinned } from "../pinned";

const scenario = pinned(spain());
const start = initialGameState(scenario);
const republic = faction("republic");
const north = faction("north");
const sub = (id: string): SubTerritoryId => id as SubTerritoryId;
const typeId = (id: string): UnitTypeId => id as UnitTypeId;
const building = (id: string): BuildProject => ({ buildingId: id as BuildingId, kind: "building" });
const build = (id: string, project: BuildProject): BuildOrder => ({ factionId: republic, kind: "build", project, subTerritoryId: sub(id) });
const recruit = (where: string, type: string): RecruitOrder => ({ factionId: republic, kind: "recruit", territoryId: territory(where), unitTypeId: typeId(type) });

describe("the balance view's rows (U11)", () => {
  it("lists each territory with its yield, a contested loss on its row, then the expenses, and totals to next turn", () => {
    const [funds, manpower] = ledgersFor(scenario, start, republic, [build("madrid", building("fortifications")), recruit("madrid", "militia-column")]);
    expect(funds).toBeDefined();
    const values = funds!.rows.map((row) => row.value);
    expect(funds!.total).toBe(values.reduce((sum, value) => sum + value, 0));
    const territories = funds!.rows.filter((row) => row.kind === "territory");
    expect(territories.map((row) => row.value)).toEqual([...territories.map((row) => row.value)].sort((a, b) => b - a));
    const contested = territories.filter((row) => row.loss > 0);
    expect(contested.length).toBeGreaterThan(0);
    expect(contested.every((row) => row.value === 0 && row.yield === row.loss && /^\d+\/\d+ held$/u.test(row.note ?? ""))).toBe(true);
    expect(funds!.rows.slice(-3).map((row) => [row.label, row.note, row.value])).toEqual([
      ["Builds under way", "paid when queued", 0],
      ["Replenish", "none planned", -0],
      ["Upkeep", "18 units", -4.5]
    ]);
    expect(funds!.now).toBe(funds!.held - funds!.spent);
    expect(funds!.spent).toBeGreaterThan(0);
    expect(manpower!.rows.find((row) => row.key === "replenish")?.value).toBe(-0);
  });

  it("leaves out territories that yield none of a resource unless contested, and has no raid row without a raid", () => {
    const [funds] = ledgersFor(scenario, start, republic, []);
    expect(funds!.rows.every((row) => row.kind !== "territory" || row.yield !== 0 || row.loss > 0 || row.note !== undefined)).toBe(true);
    expect(funds!.rows.some((row) => row.kind === "raid")).toBe(false);
    expect(funds!.spent).toBe(0);
  });
});

describe("why a unit takes no Replenish (U12)", () => {
  const base = start;
  const wadRas = armyIn(base, "rep-wad-ras-1");
  const worn: GameState = { ...base, units: { ...base.units, [wadRas.id]: { ...wadRas, strength: Math.round(wadRas.strength / 2) } } };
  // A scenario where infantry regiments take no Replenish order.
  const noInfantry: Scenario = { ...scenario, index: { ...scenario.index, unitTypes: new Map([...scenario.index.unitTypes].map(([id, entry]) => [id, id === "infantry-regiment" ? { ...entry, orders: entry.orders.filter((kind) => kind !== "replenish") } : entry])) } };
  const replenishSkipReason = (within: Scenario, state: GameState, unit: UnitState): string | undefined => replenishProblem(within, state, unit)?.code;

  it("says why a unit is skipped", () => {
    expect(replenishSkipReason(scenario, worn, worn.units[wadRas.id]!)).toBeUndefined();
    expect(replenishSkipReason(scenario, base, wadRas)).toBe("full-strength");
    expect(replenishSkipReason(noInfantry, worn, worn.units[wadRas.id]!)).toBe("type-cannot-replenish");
    const contested = Object.keys(base.control).find((id) => scenario.index.subTerritoriesByTerritory.get(id as TerritoryId)?.some((entry) => base.subTerritories[entry.id]?.holder === republic) === true
      && scenario.index.subTerritoriesByTerritory.get(id as TerritoryId)?.some((entry) => base.subTerritories[entry.id]?.holder !== republic) === true)!;
    expect(replenishSkipReason(scenario, base, { ...wadRas, strength: 1, territoryId: contested as TerritoryId })).toBe("replenish-contested");
    const enemy = Object.entries(base.control).find(([id, control]) => control.kind === "controlled" && control.factionId === north && scenario.index.subTerritoriesByTerritory.get(id as TerritoryId)?.every((entry) => base.subTerritories[entry.id]?.holder === north) === true)![0];
    expect(replenishSkipReason(scenario, base, { ...wadRas, strength: 1, territoryId: enemy as TerritoryId })).toBe("replenish-not-held");
    const plain = { ...scenario };
    delete (plain as { recruitment?: unknown }).recruitment;
    expect(replenishSkipReason(plain, base, wadRas)).toBe("replenishing-unavailable");
  });
});
