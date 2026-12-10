// What a place can recruit and build, judged against the plan, and when a build finishes.
import { describe, expect, it } from "vitest";
import { buildChoices, recruitChoices, type BuildChoice } from "../../main/engine/actions";
import { finishTurn } from "../../main/engine/actions/production";
import { projectCost, projectKey } from "../../main/engine/economy/catalogue";
import { recruitSlots } from "../../main/engine/recruitment/sites";
import { initialGameState, resolveTurn } from "../../main/engine/resolution";
import type {
  BuildOrder,
  BuildProject,
  GameState,
  Order,
  RecruitOrder,
  ResourceId,
  TerritoryId,
  UnitTypeId
} from "../../main/engine/types";
import { faction, spainWithAir, territory, tiny } from "../support/support";

const scenario = spainWithAir();
const start = initialGameState(scenario);
const republic = faction("republic");
const south = faction("south");
const madrid = territory("madrid");

function codes(choices: readonly { readonly availability: BuildChoice["availability"] }[]): readonly string[] {
  return choices.map(({ availability }) => (availability.ok ? "ok" : availability.refusal.code));
}

function recruits(territoryId: TerritoryId, typeId: string, count: number): readonly RecruitOrder[] {
  return Array.from({ length: count }, (): RecruitOrder => ({
    factionId: republic,
    kind: "recruit",
    territoryId,
    unitTypeId: typeId as UnitTypeId
  }));
}

describe("recruit choices", () => {
  it("list the types the faction raises, each with its reason", () => {
    const choices = recruitChoices(scenario, start, republic, madrid, []);
    const raisable = scenario.unitTypes.filter(
      (type) => type.recruit !== undefined && (type.recruit.factionIds?.includes(republic) ?? true)
    );
    expect(choices.map((choice) => choice.unitTypeId)).toEqual(raisable.map((type) => type.id));
    expect(raisable.length).toBeLessThan(scenario.unitTypes.filter((type) => type.recruit !== undefined).length);
    expect(codes(choices)).toContain("ok");
    expect(new Set(codes(choices))).toEqual(new Set(["ok"]));
    // A type whose buildings Murcia lacks is locked, with every reason.
    const murcia = recruitChoices(scenario, start, republic, territory("murcia"), []);
    expect(murcia.find((choice) => !choice.availability.ok)?.availability).toMatchObject({
      ok: false,
      refusal: { code: "recruit-locked", refusals: [{ code: "requirements-missing" }] }
    });
  });

  it("are refused where the faction can't recruit at all", () => {
    expect(new Set(codes(recruitChoices(scenario, start, republic, territory("asturias"), [])))).toEqual(
      new Set(["recruit-contested"])
    );
    expect(new Set(codes(recruitChoices(scenario, start, republic, territory("castilla-y-leon"), [])))).toEqual(
      new Set(["recruit-not-held"])
    );
    expect(recruitChoices(tiny(), initialGameState(tiny()), faction("red"), territory("westfold"), [])).toEqual([]);
  });

  it("are refused once the plan fills the slots, or spends the money", () => {
    const open = recruitChoices(scenario, start, republic, madrid, []).find(
      (choice) => choice.availability.ok
    )!.unitTypeId;
    const slots = recruitSlots(scenario, start, madrid);
    const full = recruitChoices(scenario, start, republic, madrid, recruits(madrid, open, slots)).find(
      (choice) => choice.unitTypeId === open
    );
    expect(full?.availability).toEqual({ ok: false, refusal: { code: "recruit-slots-full", slots } });
    // Recruits elsewhere spend the Republic's Funds.
    const elsewhere = recruits(territory("catalunya"), open, 7);
    const short = recruitChoices(scenario, start, republic, madrid, elsewhere).find(
      (choice) => choice.unitTypeId === open
    );
    expect(short?.availability).toMatchObject({ ok: false, refusal: { code: "resources-short" } });
    const broke: GameState = { ...start, treasuries: { ...start.treasuries, [republic]: {} } };
    expect(
      codes(recruitChoices(scenario, broke, republic, madrid, [])).filter((code) => code !== "recruit-locked")
    ).toEqual(
      codes(recruitChoices(scenario, broke, republic, madrid, []))
        .filter((code) => code !== "recruit-locked")
        .map(() => "resources-short")
    );
  });

  it("are refused when next turn's upkeep would run short", () => {
    // The South has no Manpower income: a recruit that takes its last Manpower leaves none for upkeep.
    const ceuta = territory("ceuta");
    const open = recruitChoices(scenario, start, south, ceuta, []).filter((choice) => choice.availability.ok);
    expect(open.length).toBeGreaterThan(0);
    const type = scenario.index.unitTypes.get(open[0]!.unitTypeId)!;
    const poor: GameState = {
      ...start,
      carry: {},
      treasuries: {
        ...start.treasuries,
        [south]: { funds: 99, manpower: type.recruit?.cost["manpower" as ResourceId] ?? 0 }
      }
    };
    expect(
      recruitChoices(scenario, poor, south, ceuta, []).find((choice) => choice.unitTypeId === type.id)?.availability
    ).toMatchObject({ ok: false, refusal: { code: "upkeep-short" } });
  });
});

describe("build choices", () => {
  const madridCapital = scenario.index.territories.get(madrid)!.capitalSubTerritoryId!;
  const ofSite = (choices: readonly BuildChoice[], project: BuildProject): BuildChoice | undefined =>
    choices.find(
      (choice) => choice.subTerritoryId === madridCapital && projectKey(choice.project) === projectKey(project)
    );
  const order = (project: BuildProject): BuildOrder => ({
    factionId: republic,
    kind: "build",
    project,
    subTerritoryId: madridCapital
  });

  it("list the projects each district the faction holds may take, with their reasons", () => {
    const choices = buildChoices(scenario, start, republic, madrid, []);
    expect(choices.length).toBeGreaterThan(0);
    expect(choices.every((choice) => start.subTerritories[choice.subTerritoryId]?.holder === republic)).toBe(true);
    expect(codes(choices)).toContain("ok");
    expect(buildChoices(scenario, start, republic, territory("castilla-y-leon"), [])).toEqual([]);
    expect(new Set(codes(buildChoices(scenario, start, republic, territory("asturias"), [])))).toEqual(
      new Set(["build-contested"])
    );
    expect(buildChoices(tiny(), initialGameState(tiny()), faction("red"), territory("westfold"), [])).toEqual([]);
  });

  it("finish behind what the district's queue already holds, the plan's builds included", () => {
    const first = buildChoices(scenario, start, republic, madrid, []).find(
      (choice) => choice.subTerritoryId === madridCapital && choice.availability.ok
    )!;
    const turns = projectCost(scenario, first.project)!.turns;
    expect(first.finishesOnTurn).toBe(start.turnNumber - 1 + turns);
    const after = buildChoices(scenario, start, republic, madrid, [order(first.project)]);
    const second = after.find((choice) => choice.subTerritoryId === madridCapital && choice.availability.ok)!;
    expect(second.finishesOnTurn).toBe(first.finishesOnTurn + projectCost(scenario, second.project)!.turns);
    // Planned once, the same building is queued already.
    if (first.project.kind === "building")
      expect(ofSite(after, first.project)?.availability).toEqual({ ok: false, refusal: { code: "already-queued" } });
  });

  it("finish on the turn the reveal completes them", () => {
    const first = buildChoices(scenario, start, republic, madrid, []).find(
      (choice) =>
        choice.subTerritoryId === madridCapital &&
        choice.availability.ok &&
        projectCost(scenario, choice.project)!.turns >= 2
    )!;
    let state = start;
    let completed: number | undefined;
    for (let turn = 0; turn < 6 && completed === undefined; turn += 1) {
      const orders: readonly Order[] = turn === 0 ? [order(first.project)] : [];
      const result = resolveTurn(scenario, state, [{ factionId: republic, orders }], 3);
      if (
        result.outcomes.some(
          (outcome) =>
            outcome.kind === "build-completed" &&
            outcome.subTerritoryId === madridCapital &&
            projectKey(outcome.project) === projectKey(first.project)
        )
      )
        completed = state.turnNumber;
      // The game service opens the next turn.
      state = { ...result.finalState, turnNumber: state.turnNumber + 1 };
    }
    expect(completed).toBe(first.finishesOnTurn);
    // An item in progress counts only the turns it has left.
    const queued = state.subTerritories[madridCapital]!;
    expect(
      finishTurn(scenario, 5, [{ factionId: republic, paid: {}, progress: 1, project: first.project }], first.project)
    ).toBe(5 - 1 + (projectCost(scenario, first.project)!.turns - 1) + projectCost(scenario, first.project)!.turns);
    expect(queued.queue).toEqual([]);
  });

  it("are refused once the plan spends the money, and when a build would leave the plan's recruits short of upkeep", () => {
    const poor: GameState = { ...start, treasuries: { ...start.treasuries, [republic]: { funds: 6, manpower: 10 } } };
    const plan = recruits(territory("catalunya"), "infantry-regiment", 1);
    expect(codes(buildChoices(scenario, poor, republic, madrid, plan)).filter((code) => code === "ok")).toEqual([]);
    // The South's builds take the Funds its recruit's upkeep needs.
    const ceuta = territory("ceuta");
    const recruit = recruitChoices(scenario, start, south, ceuta, []).find((choice) => choice.availability.ok)!;
    const planned: readonly Order[] = [
      { factionId: south, kind: "recruit", territoryId: ceuta, unitTypeId: recruit.unitTypeId }
    ];
    const tight: GameState = {
      ...start,
      carry: {},
      treasuries: { ...start.treasuries, [south]: { funds: 12, manpower: 5 } }
    };
    const choices = buildChoices(scenario, tight, south, ceuta, planned);
    const withoutRecruit = buildChoices(scenario, tight, south, ceuta, []);
    expect(codes(choices)).toContain("upkeep-short");
    expect(codes(withoutRecruit)).not.toContain("upkeep-short");
  });
});
