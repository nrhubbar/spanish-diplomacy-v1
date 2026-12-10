// The standing battle's attacker and defender are fixed by who began the battle.
import { describe, expect, it } from "vitest";
import {
  initialStandingRoles,
  type RoleBattle,
  settleStandingRoles,
  standingRoleAt
} from "../../../main/engine/d20/roles";
import { initialGameState } from "../../../main/engine/resolution";
import type { Armies } from "../../../main/engine/board";
import type { GameState, ScenarioId, UnitId, UnitState, UnitTypeId } from "../../../main/engine/types";
import { faction, shippedRegistry, spain, spainId, territory } from "../../support/support";

const scenario = spain();
const where = territory("la-rioja");
/** The test's armies `u0` to `u5` are regiments raised in play, so every rule can look them up. */
const start: GameState = {
  ...initialGameState(scenario),
  raised: Object.fromEntries(
    [0, 1, 2, 3, 4, 5].map((index) => {
      const id = `u${String(index)}` as UnitId;
      return [id, { factionId: faction("republic"), fullStrength: 100, id, type: "infantry-regiment" as UnitTypeId }];
    })
  )
};

function armies(...factions: readonly string[]): Armies {
  const units: Record<UnitId, UnitState> = {};
  factions.forEach((factionId, index) => {
    const id = `u${String(index)}` as UnitId;
    units[id] = {
      factionId: faction(factionId),
      fatigue: 0,
      id,
      morale: { demoralized: false, quietTurns: 0 },
      strength: 100,
      territoryId: where
    };
  });
  return units;
}

const assault = (attacker: string, ...defenders: readonly string[]): RoleBattle => ({
  attackerFactionId: faction(attacker),
  defenderFactionIds: defenders.map((id) => faction(id)),
  territoryId: where
});

const roles = (attacker: string, defender: string, extraAttackers?: readonly string[]) => ({
  [where]: {
    attacker: faction(attacker),
    defender: faction(defender),
    ...(extraAttackers === undefined ? {} : { extraAttackers: extraAttackers.map((id) => faction(id)) })
  }
});

describe("standing roles at the start (item 23)", () => {
  it("designates the attacker of every contested territory in both shipped scenarios", () => {
    expect(initialGameState(scenario).standingRoles).toEqual({
      andalucia: { attacker: "south", defender: "republic" },
      aragon: { attacker: "republic", defender: "north" },
      asturias: { attacker: "republic", defender: "north" },
      extremadura: { attacker: "north", defender: "republic" },
      "islas-baleares": { attacker: "republic", defender: "south" },
      "pais-vasco": { attacker: "north", defender: "republic" }
    });
    const napoleon = shippedRegistry().require("third-coalition-1805" as ScenarioId).scenario;
    expect(initialGameState(napoleon).standingRoles).toEqual({
      serbia: { attacker: "serbia", defender: "ottoman-empire" }
    });
    expect(
      shippedRegistry()
        .require(spainId)
        .scenario.territories.filter((entry) => entry.initialControl.kind === "contested")
        .every((entry) => entry.startAttackerFactionId !== undefined)
    ).toBe(true);
  });

  it("makes the capital holder the defender when three sides contest a territory, the rest attacking", () => {
    const three = {
      ...scenario,
      territories: scenario.territories.map((entry) =>
        entry.id === territory("andalucia")
          ? {
              ...entry,
              initialControl: {
                factionIds: [faction("republic"), faction("south"), faction("north")],
                kind: "contested" as const
              },
              startAttackerFactionId: faction("north")
            }
          : entry
      )
    };
    const capital = three.index.subTerritories.get(
      three.index.territories.get(territory("andalucia"))!.capitalSubTerritoryId!
    )!.startHolder;
    const others = [faction("republic"), faction("south")].filter((id) => id !== capital);
    expect(initialStandingRoles(three)[territory("andalucia")]).toEqual({
      attacker: "north",
      defender: capital,
      extraAttackers: others
    });
  });

  it("skips a contested territory with no named attacker", () => {
    const unnamed = {
      ...scenario,
      territories: scenario.territories.map(
        (entry) =>
          Object.fromEntries(Object.entries(entry).filter(([key]) => key !== "startAttackerFactionId")) as typeof entry
      )
    };
    expect(initialStandingRoles(unnamed)).toEqual({});
  });
});

describe("settling the roles (item 23)", () => {
  const settle = (present: Armies, previous: GameState["standingRoles"], battles: readonly RoleBattle[] = []) =>
    settleStandingRoles(scenario, start, present, previous, battles)[where];

  it("makes the side that moved in the attacker and the side it attacked the defender", () => {
    expect(settle(armies("north", "republic"), undefined, [assault("north", "republic")])).toEqual({
      attacker: "north",
      defender: "republic"
    });
  });

  it("never flips the roles for reinforcements or a stronger defender", () => {
    expect(settle(armies("north", "republic", "republic", "republic"), roles("north", "republic"))).toEqual({
      attacker: "north",
      defender: "republic"
    });
  });

  it("adds a third side that assaulted and stayed as a further attacker of the same defender", () => {
    expect(
      settle(armies("north", "republic", "south"), roles("north", "republic"), [assault("south", "north", "republic")])
    ).toEqual({ attacker: "north", defender: "republic", extraAttackers: ["south"] });
  });

  it("promotes a further attacker when the first attacker is gone", () => {
    expect(settle(armies("republic", "south"), roles("north", "republic", ["south"]))).toEqual({
      attacker: "south",
      defender: "republic"
    });
  });

  it("re-forms the roles from this turn's assault once the defender is gone", () => {
    expect(
      settle(armies("north", "south"), roles("north", "republic"), [assault("south", "north", "republic")])
    ).toEqual({ attacker: "south", defender: "north" });
  });

  it("without roles or an assault, has the first side not attacking there defend", () => {
    expect(settle(armies("south", "north"), undefined)).toEqual({ attacker: "south", defender: "north" });
    expect(settle(armies("south", "north", "republic"), roles("south", "republic"))).toEqual({
      attacker: "south",
      defender: "republic",
      extraAttackers: ["north"]
    });
  });

  it("clears the roles where only one side has units", () => {
    expect(settle(armies("north", "north"), roles("north", "republic"))).toBeUndefined();
  });
});

describe("reading the roles from a state (item 23)", () => {
  it("reads the stored roles, and the settled ones where none are stored", () => {
    const at = (state: GameState, id: string) => standingRoleAt(scenario, state, territory(id));
    expect(at(start, "andalucia")).toEqual({ attacker: "south", defender: "republic" });
    const bare: GameState = { ...start, standingRoles: {} };
    const andalucia = at(bare, "andalucia");
    expect(andalucia === undefined ? [] : [andalucia.attacker, andalucia.defender].sort()).toEqual([
      "republic",
      "south"
    ]);
    expect(at(start, "madrid")).toBeUndefined();
  });
});
