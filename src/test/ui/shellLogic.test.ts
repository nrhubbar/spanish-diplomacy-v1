import { describe, expect, it } from "vitest";
import { raisedUnitId } from "../../main/engine/recruitment/unitIds";
import { initialGameState } from "../../main/engine/resolution";
import type { BuildingId, SubTerritoryId, SystemOutcome, TurnOutcome, UnitTypeId } from "../../main/engine/types";
import {
  eventCount,
  factionReportTitle,
  outcomeFaction,
  outcomesByFaction
} from "../../main/presentation/screens/report/factions";
import { faction, spainWithAir, territory, unit } from "../support/support";
import { t } from "../../main/i18n";
import "../../main/i18n/en/summary";

const republic = faction("republic");
const sub = (id: string): SubTerritoryId => id as SubTerritoryId;
const hospital = { buildingId: "hospital" as BuildingId, kind: "building" as const };

describe("the report by faction", () => {
  const scenario = spainWithAir();
  const state = initialGameState(scenario);
  const militiaId = raisedUnitId(republic, "militia-column" as UnitTypeId, 3);
  const theirs: SystemOutcome = {
    demoralized: false,
    factionId: faction("south"),
    fatigue: 1,
    kind: "fatigue",
    unitId: unit("nat-x")
  };
  const ours: SystemOutcome = {
    factionId: republic,
    kind: "training-paused",
    territoryId: territory("catalunya"),
    unitId: militiaId
  };
  const ordered: SystemOutcome = {
    kind: "build-queued",
    order: { factionId: faction("north"), kind: "build", project: hospital, subTerritoryId: sub("girona") },
    paid: {},
    position: 0
  };
  const forfeited: SystemOutcome = {
    kind: "build-forfeited",
    lost: {},
    newHolder: faction("south"),
    previousHolder: republic,
    project: hospital,
    subTerritoryId: sub("girona")
  };
  const rail: SystemOutcome = { after: 1, before: 2, kind: "rail-damaged", subTerritoryId: sub("girona") };
  const lostRail: SystemOutcome = { ...rail, subTerritoryId: sub("nowhere") };
  const weather = { kind: "weather-rolled" } as unknown as TurnOutcome;
  const outcomes: readonly TurnOutcome[] = [theirs, ours, ordered, forfeited, rail, lostRail, weather];

  it("names each line's faction from its own fields", () => {
    expect(outcomes.map((outcome) => outcomeFaction(state, outcome))).toEqual([
      faction("south"),
      republic,
      faction("north"),
      republic,
      republic,
      undefined,
      undefined
    ]);
  });

  it("puts the viewer first, then the scenario's order, then lines of no faction", () => {
    const north = outcomesByFaction(scenario, state, outcomes, faction("north"));
    expect(north.map((entry) => [entry.factionId, entry.outcomes.length])).toEqual([
      [faction("north"), 1],
      [republic, 3],
      [faction("south"), 1],
      [undefined, 1]
    ]);
    // The weather has a section of its own, so it is not listed here.
    const shared = outcomesByFaction(scenario, state, outcomes, undefined);
    expect(shared.map((entry) => entry.factionId)).toEqual([republic, faction("north"), faction("south"), undefined]);
  });

  it("titles and counts each faction's part", () => {
    expect(factionReportTitle(scenario, republic, republic)).toBe(
      t("summary.scoreYou", { side: "Republican Government" })
    );
    expect(factionReportTitle(scenario, republic, faction("south"))).toBe("Republican Government");
    expect(factionReportTitle(scenario, undefined, republic)).toBe("Other events");
    expect(eventCount(1)).toBe("1 event");
    expect(eventCount(8)).toBe("8 events");
  });
});
