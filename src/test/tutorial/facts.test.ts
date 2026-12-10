// What the lessons ask of the board, at the edges: no place to farm, no free slot, peace only as a draft, no focus.
import { describe, expect, it } from "vitest";
import { courseOf } from "../../main/tutorial/course";
import {
  cityName,
  farmSite,
  manifestChoice,
  peaceWith,
  scarceResource,
  shortOfMen,
  threat
} from "../../main/tutorial/facts";
import { faction } from "../support/support";
import { atPeace, contextOf, north, onTurn, opening, republic, scenario } from "./board";

describe("facts", () => {
  it("peace as a treaty in force counts always; as a draft only when drafts are asked for", () => {
    const draft = {
      author: republic,
      clauses: [{ members: [republic, north], type: "non-aggression" as const }],
      id: "republic-1",
      lifetime: 5,
      marks: {},
      orders: [],
      parties: [republic, north],
      revision: 1
    };
    const drafted = { ...onTurn(3), diplomacy: { drafts: [draft], next: {}, treaties: [] } };
    expect(peaceWith(contextOf(drafted), north, true)).toBe(true);
    expect(peaceWith(contextOf(drafted), north, false)).toBe(false);
    expect(peaceWith(contextOf(atPeace(onTurn(3))), north, false)).toBe(true);
    expect(peaceWith(contextOf(onTurn(3)), north, true)).toBe(false);
  });

  it("sees no threat from a rival that is not at war with the side", () => {
    expect(threat(contextOf(atPeace(onTurn(3))))).toBeUndefined();
    expect(threat(contextOf(onTurn(3)))?.rival).toBe(north);
  });

  it("has no farm place where the side holds no district, and no card to start with every slot full", () => {
    const lost = {
      ...opening,
      subTerritories: Object.fromEntries(
        Object.entries(opening.subTerritories).map(([id, site]) => [id, { ...site, holder: north }])
      )
    };
    expect(farmSite(contextOf(lost))).toBeUndefined();
    const full = {
      ...onTurn(4),
      manifest: { factions: { [republic]: { done: {}, progress: {}, slots: ["a", "b"] } }, held: {} }
    } as never;
    expect(manifestChoice(contextOf(full))).toBe(false);
  });

  it("counts an empty treasury as short of men, and names an unknown city as nothing", () => {
    expect(shortOfMen(contextOf({ ...opening, treasuries: {} }))).toBe(true);
    expect(cityName(scenario, "nowhere" as never)).toBe("");
  });

  it("teaches the resource that pays for the fewest recruits, and only one a development yields", () => {
    const withStock = (stock: Record<string, number>) =>
      ({ ...opening, treasuries: { ...opening.treasuries, [republic]: stock } }) as never;
    // The opening's Republic can pay for one dearest recruit in men and several in funds.
    const opened = scarceResource(contextOf(opening));
    expect(opened).toBeDefined();
    const other = Object.keys(opening.treasuries[republic] ?? {}).find((id) => id !== opened);
    expect(other).toBeDefined();
    // Plenty of the first and none of the other turns the lesson to the other.
    expect(scarceResource(contextOf(withStock({ [opened as string]: 999, [other as string]: 0 })))).toBe(other);
    // A scenario with no developments has nothing to teach.
    const bare = { ...scenario, index: { ...scenario.index, development: new Map() } };
    expect(scarceResource({ ...contextOf(opening), scenario: bare })).toBeUndefined();
    expect(shortOfMen({ ...contextOf(opening), scenario: bare })).toBe(false);
  });

  it("chooses a course without a focus, and none for a side with nothing idle", () => {
    expect(courseOf(scenario, opening, republic).target).toBe(courseOf(scenario, opening, republic, []).target);
    const emptied = { ...opening, units: {} };
    const none = courseOf(scenario, emptied, faction("south"), []);
    expect(none).toMatchObject({ attackable: [], waiting: [] });
    expect(none.origin).toBeUndefined();
  });
});
