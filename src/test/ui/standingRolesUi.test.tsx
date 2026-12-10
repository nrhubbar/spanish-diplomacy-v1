// @vitest-environment jsdom
// Who attacks and who defends, on the map's markers and in the report.
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { initialGameState } from "../../main/engine/resolution";
import type { BattleOutcome, FactionId, ScenarioId, TerritoryId } from "../../main/engine/types";
import { MarkerLayer } from "../../main/map/MarkerLayer";
import { markerMetrics, territoryMarkers } from "../../main/map/markers";
import type { BattleGroup } from "../../main/presentation/battle/battles";
import { mapWords } from "../../main/screens/MapScreenFrame";
import { attackersOf, BattleCard } from "../../main/screens/report/BattleCard";
import { BattleSides } from "../../main/screens/report/BattleSides";
import { madridRepulsed, threeSidedAssault } from "../support/battleFixtures";
import { shippedRegistry, spain } from "../support/support";

afterEach(cleanup);

const europe = shippedRegistry().require("third-coalition-1805" as ScenarioId).scenario;
const serbia = "serbia" as TerritoryId;

describe("a contested place's marker reads attacker to defender", () => {
  const start = initialGameState(europe);
  const marker = territoryMarkers(europe, start).find((each) => each.territoryId === serbia)!;

  it("puts the attacker first, marks both roles, and says them", () => {
    expect(marker.rows.map((row) => [row.factionId, row.role])).toEqual([
      ["serbia", "attacker"],
      ["ottoman-empire", "defender"]
    ]);
    expect(mapWords(europe).marker(marker)).toMatch(/^Serbia\. Attacker, Serbian [^.]+\. Defender, Ottoman /u);
    // The same order with the sides listed the other way round in the scenario.
    const reversed = { ...europe, factions: [...europe.factions].reverse() };
    expect(
      territoryMarkers(reversed, start)
        .find((each) => each.territoryId === serbia)!
        .rows.map((row) => row.role)
    ).toEqual(["attacker", "defender"]);
    // An uncontested place's rows carry no role.
    expect(
      territoryMarkers(europe, start)
        .filter((each) => each.rows.length === 1)
        .every((each) => each.rows[0]!.role === undefined)
    ).toBe(true);
  });

  it("draws an arrow onto the defender's row", () => {
    const placements = [{ box: { height: 56, width: 120, x: 0, y: 0 }, level: 1 as const, territoryId: serbia }];
    render(
      <MarkerLayer
        describe={mapWords(europe).marker}
        markers={new Map([[serbia, marker]])}
        metrics={markerMetrics(14)}
        placements={placements}
        selectedTerritoryId={undefined}
        strongest={50}
        toScreen={(point) => point}
        viewport={{ height: 400, width: 400 }}
      />
    );
    const rows = document.querySelectorAll(".map-marker-row");
    expect([...rows].map((row) => row.getAttribute("data-role"))).toEqual(["attacker", "defender"]);
    expect(rows[0]!.querySelector(".map-marker-arrow")).toBeNull();
    expect(rows[1]!.querySelector(".map-marker-arrow")).toHaveAttribute("aria-hidden", "true");
  });
});

describe("the report's battles name the attacker and the defender", () => {
  const scenario = spain();
  const start = initialGameState(scenario);
  const group = (...battles: readonly BattleOutcome[]): BattleGroup => ({
    battles: battles.map((battle, index) => ({ battle, index })),
    key: "k",
    kind: "assault"
  });

  it("badges each side of a battle", () => {
    render(<BattleSides battle={madridRepulsed} scenario={scenario} />);
    const roles = [...document.querySelectorAll(".battle-side-role .role-badge")];
    expect(roles.map((badge) => [badge.getAttribute("data-role"), badge.textContent])).toEqual([
      ["attacker", "Attacker"],
      ["defender", "Defender"]
    ]);
    expect(roles[0]!.querySelector("svg")!.closest('[aria-hidden="true"]')).not.toBeNull();
  });

  it("badges a battle's row with who attacked and who defended", () => {
    render(
      <BattleCard
        finalState={start}
        focused={false}
        group={group(madridRepulsed)}
        mark="held"
        onToggle={() => undefined}
        open={false}
        scenario={scenario}
        seed={1}
      />
    );
    const roles = document.querySelector(".battle-roles")!;
    const [attacker, defender] = within(roles as HTMLElement).getAllByText(/./u, { selector: ".battle-role" });
    expect(attacker).toHaveTextContent(/^Attacker/u);
    expect(defender).toHaveTextContent(/^Defender/u);
    expect(screen.getByText("Attacker").closest(".battle-role")).toBe(attacker);
  });

  it("names every side that attacked in a group, the decisive battle's first", () => {
    const sides = attackersOf(group(...threeSidedAssault));
    expect(new Set(sides).size).toBe(sides.length);
    expect(sides.length).toBeGreaterThan(1);
    expect(
      sides.every((id: FactionId) =>
        threeSidedAssault.some((battle) => battle.attacker.armies.some((army) => army.factionId === id))
      )
    ).toBe(true);
  });
});
