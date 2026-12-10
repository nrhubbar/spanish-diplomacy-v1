// Each lesson of the guide fires on the state that shows its problem, and not before.
import { describe, expect, it } from "vitest";
import { goalPlaces } from "../../main/tutorial/goal";
import { lessons } from "../../main/tutorial/lessons";
import type { Context, Observation } from "../../main/tutorial/machine";
import type { LessonId } from "../../main/state/tutorialSlice";
import {
  andalucia,
  atPeace,
  contextOf,
  holdingGoal,
  madrid,
  moveFrom,
  north,
  onTurn,
  opening,
  quiet,
  republic,
  scenario,
  withManpower
} from "./board";

const starts = (id: LessonId, context: Context, observation: Observation = quiet): boolean =>
  lessons.find((lesson) => lesson.id === id)!.starts(context, observation);

describe("goalPlaces", () => {
  it("reads the cities a goal holds and their places, naming no scenario", () => {
    const places = goalPlaces(scenario, republic);
    expect(places.cities).toHaveLength(2);
    expect(places.territories).toContain(andalucia);
  });

  it("looks into any-of, and keeps a city whose place is unknown", () => {
    const goals = {
      [north]: {
        ends: true,
        requires: [
          {
            kind: "any-of" as const,
            of: [
              { kind: "holds-territory" as const, territoryId: madrid },
              { cityId: "nowhere" as never, kind: "holds-city" as const }
            ]
          }
        ]
      }
    };
    const edited = { ...scenario, victory: { ...scenario.victory, goals } };
    expect(goalPlaces(edited, north)).toEqual({ cities: ["nowhere"], territories: [madrid] });
  });

  it("reads a holds-territory goal, and gives nothing to a side with no goal", () => {
    const territories = {
      ...scenario.victory.goals,
      [north]: { ends: true, requires: [{ kind: "holds-territory" as const, territoryId: madrid }] }
    };
    const edited = { ...scenario, victory: { ...scenario.victory, goals: territories } };
    expect(goalPlaces(edited, north)).toEqual({ cities: [], territories: [madrid] });
    const none = { ...scenario, victory: { ...scenario.victory, goals: {} } };
    expect(goalPlaces(none, republic)).toEqual({ cities: [], territories: [] });
  });
});

describe("the lessons' triggers", () => {
  it("first-orders starts on turn 1 only", () => {
    expect(starts("first-orders", contextOf())).toBe(true);
    expect(starts("first-orders", contextOf(onTurn(2)))).toBe(false);
  });

  it("air-support starts on turn 2 when the side fights in Andalucía and its bombers reach it", () => {
    expect(starts("air-support", contextOf(onTurn(2)))).toBe(true);
  });

  it("air-support does not start on turn 1", () => {
    expect(starts("air-support", contextOf())).toBe(false);
  });

  it("air-support does not start when no aircraft reaches", () => {
    const state = onTurn(2);
    const grounded = {
      ...state,
      units: Object.fromEntries(
        Object.entries(state.units).filter(
          ([, unit]) => unit.factionId !== republic || (!unit.id.includes("bombers") && !unit.id.includes("fighters"))
        )
      )
    };
    expect(starts("air-support", contextOf(grounded))).toBe(false);
  });

  it("air-support starts when the plan moves into the goal ground, not otherwise", () => {
    const calm = {
      ...onTurn(2),
      control: { ...opening.control, [andalucia]: { factionId: north, kind: "controlled" as const } }
    };
    const fightless = {
      ...calm,
      units: Object.fromEntries(
        Object.entries(calm.units).filter(([, unit]) => unit.territoryId !== andalucia || unit.factionId !== republic)
      )
    };
    expect(starts("air-support", contextOf(fightless))).toBe(false);
    expect(starts("air-support", contextOf(fightless), { ...quiet, plan: [moveFrom(madrid, andalucia)] })).toBe(true);
  });

  it("peace starts on turn 3 while the North is at war next to Madrid", () => {
    expect(starts("peace", contextOf(onTurn(3)))).toBe(true);
    expect(starts("peace", contextOf(onTurn(2)))).toBe(false);
  });

  it("peace does not start with a draft already sent", () => {
    const state = onTurn(3);
    const sent = {
      ...state,
      diplomacy: {
        drafts: [
          {
            author: republic,
            clauses: [{ members: [republic, north], type: "non-aggression" as const }],
            id: "republic-1",
            lifetime: 5,
            marks: {},
            orders: [],
            parties: [republic, north],
            revision: 1
          }
        ],
        next: {},
        treaties: [],
        wars: state.diplomacy?.wars ?? []
      }
    };
    expect(starts("peace", contextOf(sent))).toBe(false);
  });

  it("march starts once the peace is in force and Madrid has idle units", () => {
    expect(starts("march", contextOf(onTurn(3)))).toBe(false);
    expect(starts("march", contextOf(atPeace(onTurn(3))))).toBe(true);
  });

  it("farms starts when Manpower is below the dearest recruit", () => {
    expect(starts("farms", contextOf(withManpower(2, onTurn(2))))).toBe(true);
    expect(starts("farms", contextOf(withManpower(2)))).toBe(false);
  });

  it("farms starts on turn 4 regardless, with the plain line", () => {
    const rich = contextOf(withManpower(30, onTurn(3)));
    expect(starts("farms", rich)).toBe(false);
    const late = contextOf(withManpower(30, onTurn(4)));
    expect(starts("farms", late)).toBe(true);
    const lesson = lessons.find((each) => each.id === "farms")!;
    expect(lesson.steps[0]!.show(late, quiet).line).toBe("tutorial.farms.plain");
    const short = contextOf(withManpower(0, onTurn(2)));
    expect(lesson.steps[0]!.show(short, quiet).line).toBe("tutorial.farms.short");
  });

  it("manifest starts on turn 4 with Sevilla unheld and a free slot", () => {
    expect(starts("manifest", contextOf(onTurn(4)))).toBe(true);
    expect(starts("manifest", contextOf(onTurn(3)))).toBe(false);
  });

  it("manifest does not start with Sevilla and Córdoba held", () => {
    expect(starts("manifest", contextOf(holdingGoal(onTurn(4))))).toBe(false);
  });

  it("won starts on a game-over the viewer won, not one they lost", () => {
    expect(starts("won", contextOf(), { ...quiet, over: { won: true }, scene: "results" })).toBe(true);
    expect(starts("won", contextOf(), { ...quiet, over: { won: false }, scene: "results" })).toBe(false);
    expect(starts("won", contextOf(), { ...quiet, scene: "results" })).toBe(false);
  });
});
