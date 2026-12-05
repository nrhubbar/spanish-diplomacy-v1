// The guided first turn's pure machine: every step, skips, out-of-order play, a turn with no legal attack, restart.
import { describe, expect, it } from "vitest";
import { initialGameState } from "../../main/engine/resolution";
import type { FactionId, Order, TerritoryId } from "../../main/engine/types";
import { courseOf } from "../../main/tutorial/course";
import { begin, type Context, type Observation, read, skip, type TutorialRun } from "../../main/tutorial/machine";
import { faction, shippedRegistry, spainId, territory } from "../support";

const scenario = shippedRegistry().require(spainId).scenario;
const state = initialGameState(scenario);
const republic = faction("republic");
const contextOf = (side: FactionId = republic): Context => ({ course: courseOf(scenario, state, side), factionId: side, scenario, state });
const context = contextOf();
const madrid = territory("madrid");
const castile = territory("castilla-y-leon");
const unitAt = (place: TerritoryId) => Object.values(state.units).find((unit) => unit.factionId === republic && unit.territoryId === place)!.id;
const quiet: Observation = { battles: 0, card: "none", choosing: false, plan: [], scene: "planning", ticked: 0 };
const move = (to: TerritoryId): Order => ({ factionId: republic, from: madrid, kind: "move", to, unitId: unitAt(madrid) });
const recruit: Order = { factionId: republic, kind: "recruit", territoryId: madrid, unitTypeId: scenario.unitTypes.find((type) => type.recruit !== undefined)!.id };
const start = (): TutorialRun => begin("local-1", 1);
const ids = (run: TutorialRun, observation: Observation, ctx = context) => read(ctx, run, observation).step?.id;

describe("the course", () => {
  it("chooses Madrid, its attack on Castilla y León and a recruit place, the same each time", () => {
    expect(context.course).toMatchObject({ attackable: [castile], origin: madrid, recruitAt: madrid, target: castile });
    expect(courseOf(scenario, state, republic)).toEqual(context.course);
  });
});

describe("the steps in order", () => {
  it("opens at the place with the most idle forces", () => {
    const reading = read(context, start(), quiet);
    expect(reading.step).toMatchObject({ id: "open", index: 1, line: "tutorial.open", pointer: { kind: "place", territoryId: madrid }, total: 6, values: { place: "Madrid" } });
  });

  it("asks to tick once the place is open, pointing into the card", () => {
    const step = read(context, start(), { ...quiet, card: "place", opened: madrid }).step;
    expect(step).toMatchObject({ id: "tick", line: "tutorial.tick", pointer: { element: "tick", kind: "element" } });
  });

  it("points back at the place when the card open has no idle forces", () => {
    const step = read(context, start(), { ...quiet, card: "place", opened: territory("galicia") }).step;
    expect(step).toMatchObject({ id: "tick", line: "tutorial.open", pointer: { kind: "place", territoryId: madrid } });
  });

  it("asks to attack once units are ticked: Move or attack, then the target row", () => {
    const ticked: Observation = { ...quiet, card: "place", opened: madrid, ticked: 5 };
    expect(read(context, start(), ticked).step).toMatchObject({ id: "attack", line: "tutorial.attack", pointer: { element: "move", kind: "element" }, values: { place: "Castilla y León" } });
    expect(read(context, start(), { ...ticked, choosing: true }).step?.pointer).toEqual({ element: "pick", kind: "element", territoryId: castile });
  });

  it("points inside the enemy place's Invade card when the player opens it", () => {
    const after = read(context, start(), { ...quiet, card: "place", opened: castile });
    expect(after.run.done).toEqual(["open", "tick"]);
    expect(after.step).toMatchObject({ id: "attack", line: "tutorial.attack", pointer: { element: "invade", kind: "element", territoryId: madrid } });
  });

  it("falls back to ticking, or to the place, while the attack is not yet reachable", () => {
    const first = read(context, start(), { ...quiet, card: "place", opened: madrid, ticked: 3 });
    const gone = read(context, first.run, { ...quiet, card: "place", opened: madrid });
    expect(gone.step).toMatchObject({ id: "attack", line: "tutorial.tick" });
    expect(read(context, first.run, quiet).step).toMatchObject({ id: "attack", line: "tutorial.open" });
  });

  it("asks to recruit after the attack, at the place first and then in its card", () => {
    const plan = [move(castile)];
    expect(read(context, start(), { ...quiet, plan }).step).toMatchObject({ id: "recruit", line: "tutorial.recruit", pointer: { kind: "place", territoryId: madrid }, values: { place: "Madrid" } });
    expect(read(context, start(), { ...quiet, card: "place", opened: madrid, plan }).step?.pointer).toEqual({ element: "recruit", kind: "element" });
    expect(read(context, start(), { ...quiet, card: "place", choosing: true, opened: madrid, plan }).step?.pointer).toEqual({ kind: "place", territoryId: madrid });
  });

  it("asks to end the turn, then to send the orders from the Orders list", () => {
    const plan = [move(castile), recruit];
    expect(read(context, start(), { ...quiet, plan }).step).toMatchObject({ id: "end", index: 5, line: "tutorial.end", pointer: { element: "end-turn", kind: "element" } });
    expect(read(context, start(), { ...quiet, card: "orders", plan }).step).toMatchObject({ id: "end", line: "tutorial.send", pointer: { element: "send", kind: "element" } });
  });

  it("asks to open a battle of the report, then finishes", () => {
    const results: Observation = { ...quiet, battles: 3, card: "report", scene: "results" };
    const reading = read(context, start(), results);
    expect(reading.step).toMatchObject({ id: "report", index: 6, pointer: { element: "battle", kind: "element" } });
    expect(read(context, start(), { ...results, card: "other" }).step?.pointer).toEqual({ element: "report", kind: "element" });
    const done = read(context, reading.run, { ...results, battleOpen: true });
    expect(done.step).toBeUndefined();
    expect(done.run.ended).toBe("finished");
  });

  it("finishes at the report when no battle was fought", () => {
    expect(read(context, start(), { ...quiet, scene: "results" }).run.ended).toBe("finished");
  });
});

describe("skips, out-of-order play and restart", () => {
  it("ends on a skip, and says nothing after", () => {
    const skipped = skip(start());
    expect(skipped.ended).toBe("skipped");
    expect(skip(skipped)).toBe(skipped);
    expect(read(context, skipped, quiet)).toEqual({ run: skipped });
  });

  it("marks what the player did in any order, and waits on what is left", () => {
    // Recruiting first: the guide still asks to open, and does not ask for the recruit again later.
    const first = read(context, start(), { ...quiet, plan: [recruit] });
    expect(first.run.done).toEqual(["open", "recruit"]);
    expect(first.step?.id).toBe("tick");
    const later = read(context, first.run, { ...quiet, plan: [] });
    expect(later.run.done).toEqual(["open", "recruit"]);
    expect(read(context, later.run, { ...quiet, plan: [move(castile)] }).step?.id).toBe("end");
  });

  it("counts a move elsewhere as a tick but not as the attack", () => {
    const plan = [move(territory("aragon"))];
    expect(read(context, start(), { ...quiet, plan }).run.done).toEqual(["open", "tick"]);
  });

  it("drops every planning step once the turn is sent early", () => {
    const reading = read(context, start(), { ...quiet, battles: 1, scene: "results" });
    expect(reading.run.done).toEqual(["open", "tick", "attack", "recruit", "end"]);
    expect(reading.step?.id).toBe("report");
  });

  it("is over once the next turn is being planned", () => {
    const later = { ...context, state: { ...state, turnNumber: 2 } };
    expect(read(later, start(), quiet).run.ended).toBe("finished");
  });

  it("restarts from the first step", () => {
    const run = read(context, start(), { ...quiet, plan: [move(castile)] }).run;
    expect(run.done.length).toBeGreaterThan(0);
    expect(read(context, begin("local-1", 1), quiet).step?.id).toBe("open");
  });
});

describe("a board with no legal attack", () => {
  const south = contextOf(faction("south"));

  it("leaves the attack step out and counts five", () => {
    expect(south.course.target).toBeUndefined();
    const step = read(south, start(), { ...quiet, card: "place", opened: south.course.origin!, ticked: 2 }).step;
    expect(step).toMatchObject({ id: "recruit", total: 5 });
  });

  it("still opens, ticks, recruits, ends and reads", () => {
    expect(read(south, start(), quiet).step).toMatchObject({ id: "open", total: 5 });
  });
});

describe("a side with nothing to do", () => {
  it("goes straight to ending the turn", () => {
    const empty: Context = { ...context, course: { attackable: [], waiting: [] } };
    expect(read(empty, start(), quiet).step).toMatchObject({ id: "end", index: 1, total: 2 });
    expect(ids(start(), { ...quiet, scene: "results" }, empty)).toBeUndefined();
  });
});
