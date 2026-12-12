// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { initialGameState } from "../../main/engine/resolution";
import type { GameState } from "../../main/engine/types";
import { victoryProgress } from "../../main/engine/victory";
import { loadPackage, PackageValidationError } from "../../main/scenarios/loader";
import { GoalList, StandingMeter } from "../../main/screens/GoalList";
import { selectVictoryStanding } from "../../main/state/selectors";
import tinyMap from "../fixtures/scenarios/tiny-front/map.json";
import tinyScenario from "../fixtures/scenarios/tiny-front/scenario.json";
import { city, faction, spain, territory, testRegistry, tiny } from "../support/support";
import { t } from "../../main/i18n";
import "../../main/i18n/en/app";
import "../../main/i18n/en/goals";

afterEach(cleanup);

describe("the faction briefing's data", () => {
  const assetPaths = new Set([
    "src/test/fixtures/scenarios/tiny-front/geometry.svg",
    "src/test/fixtures/scenarios/tiny-front/foot.svg"
  ]);
  const load = (scenarioDocument: unknown) => () =>
    loadPackage({
      assetPaths,
      mapDocument: tinyMap,
      mapPath: "map.json",
      scenarioDocument,
      scenarioPath: "scenario.json"
    });

  it("gives every faction of every package an objective", () => {
    for (const summary of testRegistry().list()) {
      for (const entry of testRegistry().require(summary.id).scenario.factions) {
        expect(entry.briefing.objective.length, `${summary.id}/${entry.id}`).toBeGreaterThan(0);
      }
    }
  });

  it("rejects a faction without a briefing, or with empty text, and takes one without a first-turn hint", () => {
    const withoutBriefing = structuredClone(tinyScenario);
    const factions = withoutBriefing.factions.map(({ briefing, ...rest }, index) =>
      index === 0 ? rest : { ...rest, briefing }
    );
    expect(load({ ...withoutBriefing, factions })).toThrow(/factions\.0\.briefing/);

    const emptyObjective = structuredClone(tinyScenario);
    for (const entry of emptyObjective.factions) entry.briefing.objective = "";
    expect(load(emptyObjective)).toThrow(PackageValidationError);

    const noHint = structuredClone(tinyScenario);
    for (const entry of noHint.factions) delete (entry.briefing as { firstTurnHint?: string }).firstTurnHint;
    expect(load(noHint)).not.toThrow();
  });

  it("states victory numbers in objectives that match the scenario's thresholds", () => {
    for (const summary of testRegistry().list()) {
      const scenario = testRegistry().require(summary.id).scenario;
      for (const entry of scenario.factions) {
        const standing = selectVictoryStanding(scenario, initialGameState(scenario), entry.id);
        for (const [kind, measure] of [
          ["territories", standing.territories],
          ["cities", standing.cities]
        ] as const) {
          const stated = new RegExp(`(\\d+) of (\\d+) ${kind}`).exec(entry.briefing.objective);
          if (stated === null) continue;
          expect([Number(stated[1]), Number(stated[2])], `${summary.id}/${entry.id} ${kind}`).toEqual([
            measure.needed,
            measure.total
          ]);
        }
      }
    }
  });
});

describe("victory standing selector", () => {
  it("matches the engine's victory progress for every faction", () => {
    for (const scenario of [spain(), tiny()]) {
      const state = initialGameState(scenario);
      for (const entry of victoryProgress(scenario, state)) {
        const standing = selectVictoryStanding(scenario, state, entry.factionId);
        expect(standing.territories).toMatchObject({
          held: entry.territoriesControlled,
          needed: entry.territoryThreshold
        });
        expect(standing.cities).toMatchObject({ held: entry.citiesControlled, needed: entry.cityThreshold });
      }
    }
  });

  it("measures Spain against 10 of 18 territories and 19 of 25 cities", () => {
    const standing = selectVictoryStanding(spain(), initialGameState(spain()), faction("republic"));
    expect(standing.territories).toMatchObject({ needed: 10, total: 18 });
    expect(standing.cities).toMatchObject({ needed: 19, total: 25 });
  });

  it("follows live control, counting only victory territories and cities", () => {
    const scenario = tiny();
    const start = initialGameState(scenario);
    const state: GameState = {
      ...start,
      cityControl: { ...start.cityControl, [city("port-town")]: faction("red") },
      control: { ...start.control, [territory("harbor")]: { factionId: faction("red"), kind: "controlled" } }
    };
    const before = selectVictoryStanding(scenario, start, faction("red"));
    const after = selectVictoryStanding(scenario, state, faction("red"));
    expect(after.territories.held).toBe(before.territories.held + 1);
    expect(after.cities.held).toBe(before.cities.held + 1);
    expect(after).toMatchObject({ cities: { needed: 2, total: 2 }, territories: { needed: 3, total: 5 } });
  });

  it("refuses a faction the scenario does not have", () => {
    expect(() => selectVictoryStanding(tiny(), initialGameState(tiny()), faction("green"))).toThrow("Unknown faction");
  });
});

describe("the turn card's goal and meter", () => {
  it("shows the standing as a meter named by its label and the held and needed counts", () => {
    const standing = selectVictoryStanding(spain(), initialGameState(spain()), faction("republic"));
    const { held, needed, total } = standing.territories;
    const summary = t("app.briefing.standing", { held, needed, total });
    render(<StandingMeter label={t("app.briefing.territories")} measure={standing.territories} />);
    expect(
      screen.getByRole("meter", {
        name: t("app.briefing.meter", { label: t("app.briefing.territories"), standing: summary })
      })
    ).toBeInTheDocument();
  });

  it("lists the goal's conditions, each saying whether it holds", () => {
    const scenario = spain();
    render(<GoalList factionId={faction("republic")} scenario={scenario} state={initialGameState(scenario)} />);
    expect(screen.getAllByRole("listitem").length).toBeGreaterThan(0);
  });
});
