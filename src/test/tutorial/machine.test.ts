// The guide's pure machine: the first lesson's steps, lessons that begin on a problem, at most two a turn, skips and Done.
import { describe, expect, it } from "vitest";
import type { Order, UnitId } from "../../main/engine/types";
import type { TutorialRun } from "../../main/state/tutorialSlice";
import { begin, type Context, finish, type Observation, read, skip } from "../../main/tutorial/machine";
import { faction, territory } from "../support/support";
import {
  andalucia,
  atPeace,
  contextOf,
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

const context = contextOf();
const start = (turn = 1): TutorialRun => begin("local-1", turn);
const idOf = (run: TutorialRun, observation: Observation, ctx: Context = context) =>
  read(ctx, run, observation).step?.id;
const recruit: Order = {
  factionId: republic,
  kind: "recruit",
  territoryId: madrid,
  unitTypeId: scenario.unitTypes.find((type) => type.recruit !== undefined)!.id
};
const attack = moveFrom(madrid, andalucia);
/** The bombers flying Air Support over Andalucía. */
const bomber: Order = {
  factionId: republic,
  kind: "air-mission",
  mission: { kind: "support", territoryId: andalucia },
  unitId: "rep-breguet-bombers" as UnitId
};

describe("the course", () => {
  it("targets Andalucía from a place that reaches it, the same each time", () => {
    expect(context.course.target).toBe(andalucia);
    expect(context.course.origin).toBe(madrid);
    expect(context.course.attackable).toContain(andalucia);
    expect(contextOf().course).toEqual(context.course);
  });
});

describe("the first lesson", () => {
  it("begins on turn 1 and walks open, tick, attack, recruit, end in order", () => {
    const opened = { ...quiet, card: "place" as const, opened: madrid };
    expect(read(context, start(), quiet).step).toMatchObject({
      id: "open",
      lesson: "first-orders",
      line: "tutorial.open",
      pointer: { kind: "place", territoryId: madrid },
      values: { place: "Madrid" }
    });
    expect(idOf(start(), opened)).toBe("tick");
    expect(idOf(start(), { ...opened, ticked: 4 })).toBe("attack");
    expect(idOf(start(), { ...quiet, plan: [attack] })).toBe("recruit");
    expect(idOf(start(), { ...quiet, plan: [attack, recruit] })).toBe("end");
  });

  it("asks to open a battle of the report, and ends nothing by itself", () => {
    const planned = read(context, start(), { ...quiet, plan: [attack, recruit] }).run;
    const results: Observation = { ...quiet, battles: 2, card: "report", scene: "results" };
    expect(read(context, planned, results).step).toMatchObject({ id: "report", lesson: "first-orders" });
    const seen = read(context, planned, { ...results, battleOpen: true });
    expect(seen.step).toBeUndefined();
    expect(seen.run.ended).toBeUndefined();
  });

  it("marks what the player did in any order, and waits on what is left", () => {
    const first = read(context, start(), { ...quiet, plan: [recruit] });
    expect(first.run.done).toContain("recruit");
    expect(first.step?.lesson).toBe("first-orders");
    const later = read(context, first.run, quiet);
    expect(later.run.done).toContain("recruit");
  });

  it("drops every planning step once the turn is sent early", () => {
    const planning = read(context, start(), quiet).run;
    const reading = read(context, planning, { ...quiet, battles: 1, scene: "results" });
    expect(reading.run.done).toEqual(expect.arrayContaining(["open", "tick", "attack", "recruit", "end"]));
    expect(reading.step?.id).toBe("report");
  });
});

describe("lessons by turn", () => {
  it("takes at most two lessons a turn, the second after the first is done", () => {
    const turn3 = contextOf(withManpower(0, onTurn(3)));
    const one = read(turn3, start(3), quiet);
    expect(one.step?.lesson).toBe("air-support");
    expect(one.run.lessons).toEqual(["air-support"]);
    const two = read(turn3, one.run, { ...quiet, plan: [bomber] });
    expect(two.step?.lesson).toBe("peace");
    expect(two.run.lessons).toEqual(["air-support", "peace"]);
    const sent = {
      ...turn3.state,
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
        wars: turn3.state.diplomacy?.wars ?? []
      }
    };
    const three = read(contextOf(sent), two.run, { ...quiet, plan: [bomber] });
    // Farms is due too, but two lessons have begun this turn.
    expect(three.step).toBeUndefined();
    expect(three.run.lessons).toEqual(["air-support", "peace"]);
  });

  it("does not show a lesson begun and left again on the next turn", () => {
    const turn2 = contextOf(onTurn(2));
    const seen = read(turn2, start(2), quiet);
    expect(seen.step?.lesson).toBe("air-support");
    const next = read(contextOf(onTurn(3)), seen.run, quiet);
    expect(next.run.finished).toContain("air-support");
    expect(next.run.lessons).not.toContain("air-support");
    expect(next.run.turn).toBe(3);
    expect(next.run.done).toEqual([]);
  });

  it("stays open with nothing to say when no problem shows", () => {
    const calm = contextOf(
      onTurn(2, {
        ...opening,
        units: Object.fromEntries(
          Object.entries(opening.units).filter(
            ([, unit]) => unit.factionId !== republic || unit.territoryId !== andalucia
          )
        )
      })
    );
    const reading = read(calm, start(2), quiet);
    expect(reading.step?.lesson).not.toBe("first-orders");
    expect(reading.run.ended).toBeUndefined();
  });

  it("begins the march once the peace holds, and finishes it when units are sent", () => {
    const peace = contextOf(atPeace(onTurn(3, withManpower(30))));
    const reading = read(peace, { ...start(3), finished: ["air-support", "farms"] }, quiet);
    expect(reading.step).toMatchObject({ id: "march-open", lesson: "march" });
    const sent = read(peace, reading.run, { ...quiet, plan: [moveFrom(madrid, territory("castilla-la-mancha"))] });
    expect(sent.step).toBeUndefined();
  });
});

describe("the win", () => {
  const over = (won: boolean): Observation => ({ ...quiet, over: { won }, scene: "results" });

  it("reaches the last lesson on a game won, whatever else was seen", () => {
    const reading = read(context, { ...start(), finished: ["first-orders"], lessons: ["first-orders"] }, over(true));
    expect(reading.step).toMatchObject({ close: "tutorial.done", id: "won", lesson: "won", line: "tutorial.won" });
    expect(read(context, start(), over(false)).step?.id).not.toBe("won");
  });

  it("finishes on Done and says nothing after", () => {
    const run = read(context, start(), over(true)).run;
    const done = finish(run);
    expect(done.ended).toBe("finished");
    expect(finish(done)).toBe(done);
    expect(read(context, done, over(true))).toEqual({ run: done });
  });
});

describe("skips and restart", () => {
  it("ends on a skip, and says nothing after", () => {
    const skipped = skip(start());
    expect(skipped.ended).toBe("skipped");
    expect(skip(skipped)).toBe(skipped);
    expect(read(context, skipped, quiet)).toEqual({ run: skipped });
  });

  it("begins with nothing started or finished", () => {
    expect(start(5)).toEqual({ done: [], finished: [], gameId: "local-1", lessons: [], turn: 5 });
  });
});

describe("a side with nothing to do", () => {
  it("goes straight to ending the turn", () => {
    const empty: Context = { ...context, course: { attackable: [], waiting: [] } };
    expect(read(empty, start(), quiet).step).toMatchObject({ id: "end", index: 1, total: 2 });
    expect(idOf(start(), { ...quiet, scene: "results" }, empty)).toBeUndefined();
    const south = contextOf(opening, faction("south"));
    expect(read(south, start(), quiet).step?.lesson).toBe("first-orders");
  });
});

describe("the first lesson's pointers follow the open card", () => {
  const at = (opened: string, extra: Partial<Observation> = {}): Observation => ({
    ...quiet,
    card: "place",
    opened: opened as never,
    ...extra
  });

  it("points into the target's own card, the target list, Move, or back to Tick, as the attack nears", () => {
    expect(read(context, start(), at(andalucia)).step?.pointer).toMatchObject({ element: "invade" });
    expect(read(context, start(), at(madrid, { choosing: true, ticked: 3 })).step?.pointer).toMatchObject({
      element: "pick"
    });
    expect(read(context, start(), at(madrid, { ticked: 3 })).step?.pointer).toMatchObject({ element: "move" });
    const ticked = read(context, start(), at(madrid, { ticked: 3 })).run;
    const unticked = read(context, ticked, at(madrid)).step;
    expect(unticked).toMatchObject({ id: "attack", pointer: { element: "tick" } });
  });

  it("points at Recruit in the place's own card, else at the place", () => {
    const plan = [attack];
    expect(read(context, start(), at("madrid", { plan })).step?.pointer).toMatchObject({ element: "recruit" });
    expect(read(context, start(), at("madrid", { choosing: true, plan })).step?.pointer).toMatchObject({
      kind: "place"
    });
  });

  it("points at Send once the Orders list is open", () => {
    const observation: Observation = { ...quiet, card: "orders", plan: [attack, recruit] };
    expect(read(context, start(), observation).step?.pointer).toMatchObject({ element: "send" });
  });
});
