import { describe, expect, it } from "vitest";
import { placeName } from "../../main/engine/lookup";
import { raisedUnitId } from "../../main/engine/recruitment/unitIds";
import { turnModulesOf } from "../../main/engine/turnModules";
import { describeOutcome } from "../../main/presentation/report/describe";
import type {
  BattleOutcome,
  UnitTypeId,
  GameState,
  MoveOrder,
  TurnResolutionResult,
  UnitId
} from "../../main/engine/types";
import { battlesOf, loadedDice, play, shippedRegistry, spainId } from "../support/support";
import { type Piece, seaBoard, seaWorld, side, zone } from "../support/seaFixture";

const scenario = seaWorld();
/** A unit id as the game gives a recruit, so the report can name it. */
const recruit = (faction: string, type: string, serial: number): string =>
  raisedUnitId(side(faction), type as UnitTypeId, serial);

const sail = (unitId: string, faction: string, from: string, ...places: string[]): MoveOrder => ({
  factionId: side(faction),
  from: zone(from),
  kind: "move",
  legs: places.map((to) => ({ kind: "sea", to: zone(to) })),
  to: zone(places[places.length - 1] ?? from),
  unitId: unitId as UnitId
});

const atSea = (result: TurnResolutionResult): readonly BattleOutcome[] =>
  battlesOf(result).filter((battle) => battle.site.kind !== "meeting" && battle.site.territoryId === zone("mid-sea"));

describe("battles at sea", () => {
  it("are fought between fleets at war in one zone, the fleet that sailed in attacking", () => {
    const state = seaBoard(scenario, [
      ["frigate-1", "blue", "east-sea", "frigate"],
      ["frigate-2", "red", "mid-sea", "frigate"]
    ]);
    const result = play(scenario, state, [sail("frigate-1", "blue", "east-sea", "mid-sea")]);
    const [battle, ...rest] = atSea(result);
    expect(rest).toEqual([]);
    expect(battle?.attackerFactionId).toBe("blue");
    expect(battle?.site.kind === "meeting" ? undefined : battle?.site.occupation).toEqual({ kind: "held" });
    // Nobody holds a zone, so a battle there takes nothing.
    expect(result.finalState.control[zone("mid-sea")]).toBeUndefined();
    expect(result.controlChanges).toEqual([]);
  });

  it("let a fleet attack the armies at sea of a side at war with it, which fight at their at-sea penalty", () => {
    const frigate = recruit("blue", "frigate", 1);
    const foot = recruit("red", "foot", 1);
    const state = seaBoard(scenario, [
      [frigate, "blue", "east-sea", "frigate"],
      [foot, "red", "mid-sea", "foot"]
    ]);
    const result = play(scenario, state, [sail(frigate, "blue", "east-sea", "mid-sea")]);
    const [battle] = atSea(result);
    expect(battle?.attackerFactionId).toBe("blue");
    expect(battle?.defender.armies.map((army) => army.unitId)).toEqual([foot]);
    expect(battle?.modifiers).toContainEqual({ kind: "at-sea", roll: 4 });
    // The report words every outcome of a turn at sea, naming the zone.
    const lines = result.outcomes.map((outcome) => describeOutcome(scenario, outcome, result.outcomes));
    expect(lines.join(" ")).toContain("mid-sea");
  });

  it("let every fleet attack the armies at sea, which never hurt a ship", () => {
    // A third side's fleet, at war with both (the turn needs no more of a faction than its units).
    const state = seaBoard(scenario, [
      ["sotl-b", "blue", "mid-sea", "ship-of-the-line"],
      ["sotl-g", "green", "mid-sea", "ship-of-the-line"],
      ["foot-r", "red", "mid-sea", "foot"]
    ]);
    // The fleets fight each other first, then each attacks the army; every roll is the attacker's worst.
    const result = play(scenario, state, [], loadedDice([1, 1, 1]));
    const battles = atSea(result);
    expect(battles.map((battle) => battle.attackerFactionId)).toEqual(["blue", "blue", "green"]);
    const onArmy = battles.slice(1);
    expect(onArmy.map((battle) => battle.defender.armies.map((army) => army.unitId))).toEqual([["foot-r"], ["foot-r"]]);
    const ships = new Set(["sotl-b", "sotl-g"]);
    expect(onArmy.flatMap((battle) => battle.losses.filter((loss) => ships.has(loss.unitId)))).toEqual([]);
    expect(onArmy.flatMap((battle) => battle.demoralizedUnitIds.filter((id) => ships.has(id)))).toEqual([]);
  });

  it("never let an army attack a ship, nor two armies at sea fight each other", () => {
    const state = seaBoard(scenario, [
      ["foot-1", "red", "west-sea", "foot"],
      ["foot-2", "blue", "mid-sea", "foot"]
    ]);
    const result = play(scenario, state, [sail("foot-1", "red", "west-sea", "mid-sea")]);
    expect(battlesOf(result)).toEqual([]);
    expect(result.finalState.units["foot-1" as UnitId]?.territoryId).toBe("mid-sea");
    expect(result.finalState.control[zone("mid-sea")]).toBeUndefined();
  });

  it("put into an ally's port under Military Access, and back to sea when the Access ends", () => {
    const frigate = recruit("red", "frigate", 1);
    const access = (endTurn: number): NonNullable<GameState["diplomacy"]> =>
      ({
        drafts: [],
        next: {},
        treaties: [
          {
            author: side("blue"),
            clauses: [{ from: side("blue"), to: side("red"), type: "passage" }],
            endTurn,
            id: "blue-t1",
            parties: [side("blue"), side("red")],
            signedTurn: 1
          }
        ]
      }) as unknown as NonNullable<GameState["diplomacy"]>;
    const start = { ...seaBoard(scenario, [[frigate, "red", "east-sea", "frigate"]]), diplomacy: access(10) };
    const entered = play(scenario, start, [sail(frigate, "red", "east-sea", "harbor")]);
    expect(entered.finalState.units[frigate as UnitId]?.territoryId).toBe("harbor");
    expect(entered.finalState.control[zone("harbor")]).toEqual({ factionId: "blue", kind: "controlled" });
    const lapsed = play(scenario, { ...entered.finalState, diplomacy: access(entered.finalState.turnNumber - 1) }, []);
    expect(lapsed.finalState.units[frigate as UnitId]?.territoryId).toBe("east-sea");
    expect(lapsed.outcomes).toContainEqual({
      factionId: "red",
      from: "harbor",
      kind: "ships-put-to-sea",
      to: "east-sea",
      unitIds: [frigate]
    });
    expect(lapsed.outcomes.map((outcome) => describeOutcome(scenario, outcome)).join(" ")).toContain(
      placeName(scenario, zone("east-sea"))
    );
  });

  it("lose ships with a port taken in battle: they never defend it, nor retreat ashore", () => {
    const frigate = recruit("blue", "frigate", 1);
    const start = seaBoard(scenario, [
      [frigate, "blue", "harbor", "frigate"],
      [recruit("blue", "foot", 1), "blue", "harbor", "foot"],
      ...[1, 2, 3, 4, 5].map((serial): Piece => [recruit("red", "foot", serial), "red", "highlands", "foot"])
    ]);
    const assault = [1, 2, 3, 4, 5].map((serial): MoveOrder => ({
      factionId: side("red"),
      from: zone("highlands"),
      kind: "move",
      to: zone("harbor"),
      unitId: recruit("red", "foot", serial) as UnitId
    }));
    const result = play(scenario, start, assault, loadedDice([20, 20, 20, 20]));
    const [battle] = battlesOf(result);
    expect(battle?.defender.armies.map((army) => army.unitId)).not.toContain(frigate);
    expect(battle?.retreats.map((retreat) => retreat.unitId)).not.toContain(frigate);
    expect(result.finalState.control[zone("harbor")]).toEqual({ factionId: "red", kind: "controlled" });
    expect(result.finalState.units[frigate as UnitId]).toBeUndefined();
    expect(result.outcomes).toContainEqual({
      factionId: "blue",
      kind: "ships-lost",
      territoryId: "harbor",
      unitIds: [frigate]
    });
    expect(result.outcomes.map((outcome) => describeOutcome(scenario, outcome)).join(" ")).toContain(
      placeName(scenario, zone("harbor"))
    );
  });

  it("are a part of the turn only in a scenario with sea zones", () => {
    expect(turnModulesOf(scenario).map((module) => module.id)).toContain("sea");
    const spain = shippedRegistry().require(spainId).scenario;
    expect(turnModulesOf(spain).map((module) => module.id)).not.toContain("sea");
  });
});
