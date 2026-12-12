import { describe, expect, it } from "vitest";
import { t } from "../../../main/i18n";
import "../../../main/i18n/en/battleStory";
import "../../../main/i18n/en/crisis";
import type { BattleStoryOutcome, DiplomacyState, GameState } from "../../../main/engine/types";
import { needsStoryCard, storyView } from "../../../main/presentation/battle/story";
import { crisisNotices, endedCrises } from "../../../main/presentation/diplomacy/crisis";
import {
  access,
  everyoneAtWar,
  next,
  north,
  republic,
  rioja,
  south,
  storyOf,
  turnAt
} from "../../support/battleStoryFixtures";
import { loadedDice, move, play } from "../../support/support";
import "../../../main/i18n/en/card";
import "../../../main/i18n/en/manifest";

/** The story card's words and the crisis banner's, read from real battles resolved by the engine. */

const lines = (story: BattleStoryOutcome, scenario: Played["scenario"], viewer = republic) =>
  storyView(scenario, story, viewer);
type Played = ReturnType<typeof turnAt>;
const side = (view: ReturnType<typeof storyView>, id: string) => view.sides.find((entry) => entry.factionId === id);

describe("the story of a split defence with three sides", () => {
  const { result, scenario } = turnAt(2, 3, [17, 17], everyoneAtWar);
  const story = storyOf(result);
  const view = lines(story, scenario);

  it("gets the story card, because two sides attacked", () => {
    expect(needsStoryCard(story)).toBe(true);
  });

  it("puts the viewer's side first, marked as the viewer, then the defender, then the other attacker", () => {
    expect(view.sides.map((entry) => [entry.factionId, entry.you, entry.roleText])).toEqual([
      ["republic", true, t("battleStory.roleAttacker")],
      ["north", false, t("battleStory.roleDefender")],
      ["south", false, t("battleStory.roleAttacker")]
    ]);
    expect(storyView(scenario, story, south).sides.map((entry) => entry.factionId)).toEqual([
      "south",
      "north",
      "republic"
    ]);
    expect(storyView(scenario, story, undefined).sides.every((entry) => !entry.you)).toBe(true);
  });

  it("tells each attacker's share of the defence, its roll in words, and its losses", () => {
    expect(side(view, "republic")?.facts).toEqual([
      t("battleStory.howAlone"),
      t("battleStory.attackBrought", { attack: "8" }),
      t("battleStory.facingShare", { defence: "6", share: "3" }),
      t("battleStory.rolled", { die: "17", grade: "Defender destroyed", odds: "2:1", score: "17" }),
      t("battleStory.won"),
      t("battleStory.lostMen", { men: 0 })
    ]);
    expect(side(view, "south")?.facts[2]).toBe(t("battleStory.facingShare", { defence: "6", share: "4" }));
    expect(side(view, "north")?.facts).toEqual([
      t("battleStory.defenceStood", { defence: "6" }),
      t("battleStory.defenceTakes"),
      "Lost 84 men."
    ]);
  });

  it("tells where each unit ended up, and who holds the place and why", () => {
    expect(side(view, "south")?.units.map((unit) => unit.kind)).toEqual(["held", "held", "held"]);
    expect(side(view, "republic")?.units.map((unit) => unit.kind)).toEqual(["contested", "contested"]);
    expect(side(view, "north")?.units.map((unit) => unit.kind)).toEqual(["pushed-back"]);
    expect(view.holder).toEqual([
      t("battleStory.holdMost", { holder: "Southern Insurgent Command", left: "12", others: "8", place: "La Rioja" }),
      t("battleStory.contested", { place: "La Rioja" })
    ]);
  });

  it("explains the rule with this battle's numbers", () => {
    expect(view.rule.steps[0]).toBe(
      t("battleStory.ruleSplit", {
        attackers: "Southern Insurgent Command and Republican Government",
        defence: "6",
        place: "La Rioja",
        shares: "4 against Southern Insurgent Command (12) and 3 against Republican Government (8)"
      })
    );
    expect(view.rule.steps).toHaveLength(2);
  });
});

describe("the story of a combined operation", () => {
  it("tells partners who rolled once, and a crisis for the one without Military Access", () => {
    const { result, scenario } = turnAt(2, 3, [17]);
    const view = lines(storyOf(result), scenario);
    expect(side(view, "republic")?.facts.slice(0, 3)).toEqual([
      t("battleStory.howCombined", { partners: "Southern Insurgent Command" }),
      t("battleStory.attackBrought", { attack: "8" }),
      t("battleStory.facingWhole", { defence: "6" })
    ]);
    expect(view.holder[0]).toBe(t("battleStory.holdOnly", { holder: "Southern Insurgent Command", place: "La Rioja" }));
    expect(view.holder[1]).toBe(
      t("battleStory.crisisBegan", {
        holder: "Southern Insurgent Command",
        other: "Republican Government",
        when: "Turn 2 · Early August 1936"
      })
    );
    expect(view.rule.steps.map((step) => step.slice(0, 40))).toEqual([
      "Southern Insurgent Command and Republica", // wording-ok: sentence assembled from several catalog lines, scenario names or fragments of one
      "Southern Insurgent Command and Republica", // wording-ok: sentence assembled from several catalog lines, scenario names or fragments of one
      t("battleStory.ruleOnly").slice(0, 40),
      "Republican Government stayed in La Rioja" // wording-ok: sentence assembled from several catalog lines, scenario names or fragments of one
    ]);
    expect(view.rule.steps[1]).toContain(
      "are not at war, so they attacked as one. Their attack of 20 was added together and rolled once." // wording-ok: fragment of a rule step assembled from catalog lines
    );
    expect(view.rule.steps[3]).toContain(
      "must grant Republican Government Military Access there, or one of them must move all its units out" // wording-ok: fragment of a rule step assembled from catalog lines
    );
  });

  it("tells a partner with Military Access as a guest, with no crisis and no contest", () => {
    const { result, scenario } = turnAt(2, 3, [17], {
      drafts: [],
      next: {},
      treaties: [access(south, republic)]
    });
    const view = lines(storyOf(result), scenario);
    expect(side(view, "republic")?.units[0]?.text).toBe(
      t("battleStory.endGuest", { place: "La Rioja", unit: "Army r1" })
    );
    expect(view.holder).toHaveLength(1);
    expect(view.rule.steps.at(-1)).toBe(t("battleStory.ruleGuests"));
    expect(view.rule.steps.some((step) => step.includes("crisis"))).toBe(false);
  });
});

describe("the other endings and reasons", () => {
  it("tells a tie in attack left in plain words", () => {
    const { result, scenario } = turnAt(3, 3, [17, 17], everyoneAtWar);
    const view = lines(storyOf(result), scenario);
    expect(view.holder[0]).toBe(
      t("battleStory.holdTie", { holder: "Republican Government", left: "12", place: "La Rioja" })
    );
    expect(view.rule.steps).toContain(t("battleStory.ruleTie"));
  });

  it("tells a defended place, with the losing attackers sent home", () => {
    const { result, scenario } = turnAt(3, 3, [2, 2], everyoneAtWar);
    const view = lines(storyOf(result), scenario);
    expect(view.holder).toEqual([
      t("battleStory.holdDefended", { holder: "Northern Insurgent Command", place: "La Rioja" })
    ]);
    expect(side(view, "republic")?.units.map((unit) => unit.text)).toEqual([
      t("battleStory.endHome", { to: "País Vasco", unit: "Army r1" }),
      t("battleStory.endHome", { to: "País Vasco", unit: "Army r2" }),
      t("battleStory.endHome", { to: "País Vasco", unit: "Army r3" })
    ]);
    expect(side(view, "republic")?.facts.at(-1)).toBe("2 units demoralized.");
    expect(side(view, "republic")?.facts.slice(-3, -1)).toEqual([t("battleStory.lostShare"), "Lost 30 men."]);
  });

  it("tells a unit pushed back, destroyed or surrendered, and a group that rolled nothing", () => {
    const { result, scenario } = turnAt(2, 3, [17, 17], everyoneAtWar);
    const story = storyOf(result);
    const changed: BattleStoryOutcome = {
      ...story,
      armies: story.armies.map((army) =>
        army.unitId === "r1"
          ? { ...army, ending: { kind: "pushed-back", to: rioja } }
          : army.unitId === "r2"
            ? { ...army, ending: { kind: "surrendered" } }
            : army
      ),
      groups: story.groups.map((group, index) =>
        index === 1 ? { ...group, roll: undefined, won: true } : { ...group, roll: undefined, won: false }
      ),
      holder: undefined
    } as unknown as BattleStoryOutcome;
    const view = lines(changed, scenario);
    expect(side(view, "republic")?.units.map((unit) => unit.text)).toEqual([
      t("battleStory.endPushed", { to: "La Rioja", unit: "Army r1" }),
      t("battleStory.endSurrendered", { unit: "Army r2" })
    ]);
    expect(side(view, "south")?.facts).toContain(t("battleStory.noAttack"));
    expect(side(view, "republic")?.facts).toContain(t("battleStory.walkedIn"));
    expect(view.holder).toEqual([t("battleStory.holdNobody", { place: "La Rioja" })]);
  });

  it("words an entry and a standing battle, a guest defender, and a whole defence faced", () => {
    const { result, scenario } = turnAt(2, 3, [17]);
    const story = storyOf(result);
    const entry = lines({ ...story, site: "entry" }, scenario);
    expect(entry.lead).toBe(
      t("battleStory.leadEntry", {
        attackers: "Southern Insurgent Command and Republican Government",
        place: "La Rioja"
      })
    );
    expect(side(entry, "republic")?.facts[2]).toBe(t("battleStory.facingEntryWhole", { defence: "6" }));
    expect(entry.rule.steps).toContain(t("battleStory.ruleEntry", { place: "La Rioja" }));
    const splitEntry = lines({ ...story, site: "entry", split: true }, scenario);
    expect(side(splitEntry, "republic")?.facts[2]).toBe(t("battleStory.facingEntry", { share: "6" }));
    expect(lines({ ...story, site: "standing" }, scenario).lead).toBe(
      t("battleStory.leadStanding", {
        attackers: "Southern Insurgent Command and Republican Government",
        place: "La Rioja"
      })
    );
    const guest = lines(
      {
        ...story,
        sides: story.sides.map((each) => (each.factionId === "north" ? { ...each, role: "guest" as const } : each))
      },
      scenario
    );
    expect(side(guest, "north")?.facts[0]).toBe(t("battleStory.defenceGuest", { defence: "6" }));
    expect(guest.rule.steps.at(-2)).toContain(t("battleStory.ruleGuests"));
    expect(needsStoryCard({ ...story, sides: story.sides.filter((each) => each.factionId !== "south") })).toBe(false);
  });

  it("names the contested place when winners at war stay, and throws on a grade the scenario lacks", () => {
    const { result, scenario } = turnAt(2, 3, [17, 17], everyoneAtWar);
    const story = storyOf(result);
    const odd = {
      ...story,
      crisis: undefined,
      groups: story.groups.map((group) => ({
        ...group,
        roll: group.roll === undefined ? undefined : { ...group.roll, grade: "mystery" }
      }))
    } as unknown as BattleStoryOutcome;
    expect(() => lines(odd, scenario)).toThrow();
    const calm = lines({ ...story, contested: false }, scenario);
    expect(calm.holder).toHaveLength(1);
  });
});

describe("the crisis banner", () => {
  const begun = () => {
    const { result, scenario, state } = turnAt(2, 3, [17]);
    return { result, scenario, state, board: next(result) };
  };

  it("tells the side that holds the place to grant Military Access, and the other to ask for it, with the deadline as a calendar label", () => {
    const { result, scenario } = begun();
    const open = result.finalState.diplomacy?.crises ?? [];
    expect(result.outcomes.filter((outcome) => outcome.kind === "crisis-started")).toHaveLength(1);
    const [holder] = crisisNotices(scenario, south, open);
    expect(holder).toMatchObject({
      counterpart: "republic",
      drawLabel: t("crisis.drawHolder"),
      openLabel: t("crisis.openPlace"),
      place: rioja,
      status: "open",
      title: "Crisis in La Rioja",
      viewerHolds: true
    });
    expect(holder?.text).toBe(
      t("crisis.holder", { other: "Republican Government", place: "La Rioja", when: "Turn 2 · Early August 1936" })
    );
    const [other] = crisisNotices(scenario, republic, open);
    expect(other).toMatchObject({
      counterpart: "south",
      drawLabel: t("crisis.drawOther"),
      viewerHolds: false
    });
    expect(other?.text).toBe(
      t("crisis.other", { holder: "Southern Insurgent Command", place: "La Rioja", when: "Turn 2 · Early August 1936" })
    );
  });

  it("shows nothing to a side not in the crisis, or to nobody", () => {
    const { result, scenario } = begun();
    const open = result.finalState.diplomacy?.crises ?? [];
    expect(crisisNotices(scenario, north, open)).toEqual([]);
    expect(crisisNotices(scenario, undefined, open)).toEqual([]);
  });

  it("says how a crisis ended once: by Military Access, by a withdrawal, or by war", () => {
    const { board, scenario } = begun();
    const granted: GameState = {
      ...board,
      diplomacy: {
        ...(board.diplomacy as DiplomacyState),
        treaties: [access(south, republic, board.turnNumber)]
      }
    };
    const byAccess = play(scenario, granted, [], loadedDice([]));
    const [settled] = crisisNotices(
      scenario,
      republic,
      byAccess.finalState.diplomacy?.crises ?? [],
      endedCrises(byAccess.outcomes)
    );
    expect(settled).toMatchObject({
      status: "access",
      title: "Crisis in La Rioja is over",
      text: "Southern Insurgent Command granted Republican Government Military Access, so Republican Government stays there as a guest."
    });
    expect(settled?.drawLabel).toBeUndefined();

    const gone = play(
      scenario,
      board,
      [move("republic", "r1", "la-rioja", "pais-vasco"), move("republic", "r2", "la-rioja", "pais-vasco")],
      loadedDice([])
    );
    expect(crisisNotices(scenario, south, [], endedCrises(gone.outcomes))[0]).toMatchObject({
      status: "withdrawn",
      text: "Only one of Southern Insurgent Command and Republican Government still has units there."
    });

    const war = play(scenario, board, [], loadedDice([2]));
    expect(crisisNotices(scenario, republic, [], endedCrises(war.outcomes))[0]).toMatchObject({
      status: "war",
      text: "It was not settled in time. Southern Insurgent Command and Republican Government are at war and fight there."
    });
    expect(crisisNotices(scenario, north, [], endedCrises(war.outcomes))).toEqual([]);

    // A secret access settles it without saying how, to anyone told of it.
    const [quiet] = crisisNotices(
      scenario,
      republic,
      [],
      endedCrises(war.outcomes).map((outcome) => ({ ...outcome, how: "settled" as const }))
    );
    expect(quiet).toMatchObject({
      brief: t("crisis.briefSettled"),
      status: "settled",
      text: "Southern Insurgent Command and Republican Government settled it between them."
    });
  });

  it("is still open next turn, until it ends", () => {
    const { board, scenario } = begun();
    expect(crisisNotices(scenario, republic, board.diplomacy?.crises ?? [])).toHaveLength(1);
  });
});
