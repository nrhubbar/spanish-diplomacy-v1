// Each lesson read through the machine: it starts, follows the player's own actions, and closes when the thing is done.
import { describe, expect, it } from "vitest";
import type { Order, UnitId } from "../../main/engine/types";
import { marchSteps } from "../../main/tutorial/lessonSteps";
import { farmSite } from "../../main/tutorial/facts";
import { begin, type Context, type Observation, read, type Reading } from "../../main/tutorial/machine";
import type { LessonId } from "../../main/state/tutorialSlice";
import { andalucia, atPeace, contextOf, madrid, moveFrom, north, onTurn, quiet, republic, withManpower } from "./board";
import { territory } from "../support/support";

/** Reads the observations one after another, as the player acts, and gives the last reading. */
function play(context: Context, seen: readonly LessonId[], observations: readonly Observation[]): Reading {
  let run = { ...begin("local-1", context.state.turnNumber), finished: seen };
  let reading: Reading = { run };
  for (const observation of observations) {
    reading = read(context, run, observation);
    run = reading.run;
  }
  return reading;
}
const card = (opened: string, extra: Partial<Observation> = {}): Observation => ({
  ...quiet,
  card: "place",
  opened: territory(opened),
  ...extra
});
const pointer = (reading: Reading) => reading.step?.pointer;

describe("air support", () => {
  const ctx = contextOf(onTurn(2));
  const rest: readonly LessonId[] = ["first-orders", "farms", "peace", "march", "manifest"];
  const bombers: Order = {
    factionId: republic,
    kind: "air-mission",
    mission: { kind: "support", territoryId: andalucia },
    unitId: "rep-breguet-bombers" as UnitId
  };

  it("rings the aircraft's place, then its Air Support, and closes once flown", () => {
    expect(play(ctx, rest, [quiet]).step).toMatchObject({ id: "air-open", pointer: { kind: "place" } });
    expect(play(ctx, rest, [card("aragon")]).step).toMatchObject({ id: "air-open" });
    expect(play(ctx, rest, [card("madrid")]).step).toMatchObject({
      id: "air-fly",
      pointer: { element: "air-support" }
    });
    // The card was shut again: back to the aircraft's place.
    expect(play(ctx, rest, [card("madrid"), quiet]).step).toMatchObject({ id: "air-fly", pointer: { kind: "place" } });
    const flown = play(ctx, rest, [quiet, { ...quiet, plan: [bombers] }]);
    expect(flown.step).toBeUndefined();
    expect(flown.run.done).toEqual(expect.arrayContaining(["air-open", "air-fly"]));
  });
});

describe("peace", () => {
  const ctx = contextOf(onTurn(3));
  const rest: readonly LessonId[] = ["first-orders", "air-support", "farms", "march", "manifest"];
  const sent = {
    ...ctx.state,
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
      wars: ctx.state.diplomacy?.wars ?? []
    }
  };

  it("points at Diplomacy, then at the draft's Send, and closes once a peace draft is sent", () => {
    expect(pointer(play(ctx, rest, [quiet]))).toMatchObject({ element: "world-diplomacy" });
    expect(play(ctx, rest, [{ ...quiet, world: "diplomacy" }]).step).toMatchObject({
      id: "peace-offer",
      pointer: { detail: north, element: "draft-send" }
    });
    // World was opened on another tab afterwards: back to Diplomacy.
    expect(
      play(ctx, rest, [
        { ...quiet, world: "diplomacy" },
        { ...quiet, world: "manifest" }
      ]).step
    ).toMatchObject({
      id: "peace-offer",
      pointer: { element: "world-diplomacy" }
    });
    const closed = play(ctx, rest, [quiet, { ...quiet, world: "diplomacy" }]);
    const after = read(contextOf(sent), closed.run, quiet);
    expect(after.step).toBeUndefined();
    expect(after.run.done).toEqual(expect.arrayContaining(["peace-open", "peace-offer"]));
  });
});

describe("march", () => {
  const ctx = contextOf(atPeace(onTurn(3)));
  const rest: readonly LessonId[] = ["first-orders", "air-support", "peace", "farms", "manifest"];

  it("rings Madrid, then Tick, then Move, and closes once units are sent", () => {
    expect(play(ctx, rest, [quiet]).step).toMatchObject({ id: "march-open", pointer: { kind: "place" } });
    expect(play(ctx, rest, [card("madrid")]).step).toMatchObject({ id: "march-send", pointer: { element: "tick" } });
    expect(play(ctx, rest, [card("madrid", { ticked: 3 })]).step).toMatchObject({ pointer: { element: "move" } });
    expect(play(ctx, rest, [card("madrid"), card("aragon")]).step).toMatchObject({
      id: "march-send",
      pointer: { kind: "place" }
    });
    const sent = play(ctx, rest, [quiet, { ...quiet, plan: [moveFrom(madrid, andalucia)] }]);
    expect(sent.step).toBeUndefined();
  });

  it("names no place when the goal has none", () => {
    const aimless = { ...ctx, goal: { cities: [], territories: [] } };
    const send = marchSteps[1]!.show(aimless, card("madrid"));
    expect(send.target).toBe("");
  });

  it("does not begin with no place to march to", () => {
    const aimless = { ...ctx, goal: { cities: [], territories: [] } };
    expect(play(aimless, rest, [quiet]).step).toBeUndefined();
  });
});

describe("farms", () => {
  const rest: readonly LessonId[] = ["first-orders", "air-support", "peace", "march", "manifest"];
  const plain = contextOf(withManpower(30, onTurn(4)));
  const short = contextOf(withManpower(0, onTurn(2)));
  const site = farmSite(plain)!;
  const grow = (context: Context): Order => ({
    factionId: republic,
    kind: "build",
    project: { developmentId: farmSite(context)!.developmentId, kind: "development" },
    subTerritoryId: context.scenario.subTerritories[0]!.id
  });

  it("rings the place with the plain or the short line, then the farms, and closes once queued", () => {
    expect(play(plain, rest, [quiet]).step).toMatchObject({ id: "farms-open", line: "tutorial.farms.plain" });
    expect(play(short, rest, [quiet]).step).toMatchObject({ line: "tutorial.farms.short" });
    const here = play(plain, rest, [card(site.territoryId)]);
    expect(here.step).toMatchObject({ id: "farms-build", pointer: { element: "develop", kind: "element" } });
    expect(play(plain, rest, [card(site.territoryId), card("aragon")]).step).toMatchObject({
      id: "farms-build",
      pointer: { kind: "place" }
    });
    expect(play(plain, rest, [quiet, { ...quiet, plan: [grow(plain)] }]).step).toBeUndefined();
  });
});

describe("manifest", () => {
  const ctx = contextOf(onTurn(4));
  const rest: readonly LessonId[] = ["first-orders", "air-support", "peace", "march", "farms"];
  const order: Order = { factionId: republic, itemId: "x" as never, kind: "manifest", slot: 0 };

  it("points at the Manifest, then at a card to start, and closes once one is ordered", () => {
    expect(pointer(play(ctx, rest, [quiet]))).toMatchObject({ element: "world-manifest" });
    expect(play(ctx, rest, [{ ...quiet, world: "manifest" }]).step).toMatchObject({
      id: "manifest-pick",
      pointer: { element: "manifest-start" }
    });
    // Left for another tab: back to the Manifest.
    expect(
      play(ctx, rest, [
        { ...quiet, world: "manifest" },
        { ...quiet, world: "standing" }
      ]).step
    ).toMatchObject({
      pointer: { element: "world-manifest" }
    });
    expect(play(ctx, rest, [quiet, { ...quiet, plan: [order] }]).step).toBeUndefined();
  });
});
