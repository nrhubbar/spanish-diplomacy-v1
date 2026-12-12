// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { initialGameState, resolveTurn } from "../../main/engine/resolution";
import { aircraftLost, airBattle, groundSupport } from "../../main/engine/air/airBattle";
import type {
  AirBattleAircraft,
  AirBattleInput,
  AirBattleOutcome,
  AirMissionOrder,
  BattleOutcome,
  GameState,
  RaisedUnitDefinition,
  TurnOutcome,
  UnitTypeId
} from "../../main/engine/types";
import { raisedUnitId } from "../../main/engine/recruitment/unitIds";
import { groupBattles } from "../../main/presentation/battle/battles";
import { airBands, airBattleFor, airBattleView } from "../../main/presentation/battle/air";
import { unitName } from "../../main/presentation/words/names";
import { BattleAir } from "../../main/screens/report/BattleAir";
import { faction, move, spainWithAir, territory, unit } from "../support/support";
import { t } from "../../main/i18n";
import "../../main/i18n/en/air";
import "../../main/i18n/en/battleStory";

/** The air battle on the battle card. */

afterEach(cleanup);

const scenario = spainWithAir();
const republic = faction("republic");
const north = faction("north");
const target = territory("castilla-y-leon");
const plane = (
  id: string,
  mission: AirBattleAircraft["mission"],
  airRoll: number,
  supportRoll: number,
  factionId = republic
): AirBattleAircraft => ({ airRoll, factionId, mission, supportRoll, unitId: unit(id) });

/** The air battle of these planes on the Spanish table, for a die. */
function outcome(
  die: number,
  attacker: readonly AirBattleAircraft[],
  defender: readonly AirBattleAircraft[],
  antiAir: number
): AirBattleOutcome {
  const input: AirBattleInput = {
    attacker: { aircraft: attacker, antiAir: 0, factionId: republic },
    defender: { aircraft: defender, antiAir, factionId: north },
    supportMax: 2
  };
  const result = airBattle(scenario.air!.battleTable, input, die);
  return {
    aircraftLost: aircraftLost(input, result.row),
    battleIndex: 0,
    input,
    kind: "air-battle",
    result,
    support: groundSupport(input, result.row),
    territoryId: target
  };
}

describe("the air battle in words (presentation/battle/air)", () => {
  const bombers = plane("rep-breguet-bombers", "support", 1, 3);
  const fighters = plane("rep-ni52-fighters", "support", 2, 3);

  it("shows one die, both sides' aircraft and AA in one ledger, the score and the row it hit", () => {
    const view = airBattleView(
      scenario,
      outcome(12, [bombers, fighters], [plane("north-leon-recon", "patrol", 2, 0, north)], 3)
    );
    expect(view).toMatchObject({ clamp: undefined, die: 12, score: 10 });
    expect(view.ledger.total).toBe(-2);
    expect(view.ledger.rows.map((row) => row.value)).toEqual([1, 2, -2, -3]);
    expect(view.ledger.rows[0]?.label).toMatch(/ on Air Support · attackers$/u);
    expect(view.ledger.rows[2]?.label).toMatch(/ on Patrol · defenders$/u);
    expect(view.ledger.rows[3]?.label).toBe(t("air.antiAir", { territory: "Castilla y León · defenders" }));
    expect(view.bands.map(({ hit, range }) => [range, hit])).toEqual([
      ["0–3", false],
      ["4–8", false],
      ["9–12", true],
      ["13–17", false],
      ["18–20", false]
    ]);
    expect(view.bands.map(({ effect, name }) => `${name}: ${effect}`)).toEqual([
      "Defender commands the air: Defenders get Air Support. Attackers lose one aircraft.", // wording-ok: air result names come from the scenario data
      "Defender holds the edge: Defenders get Air Support. Attackers are driven off.", // wording-ok: air result names come from the scenario data
      "Contested sky: No Air Support. Every aircraft returns home.", // wording-ok: air result names come from the scenario data
      "Attacker holds the edge: Attackers get Air Support. Defenders are driven off.", // wording-ok: air result names come from the scenario data
      "Attacker commands the air: Attackers get Air Support. Defenders lose one aircraft." // wording-ok: air result names come from the scenario data
    ]);
    expect(view.results).toEqual([
      t("air.home", { side: "Republican Government" }),
      t("air.noSupportGiven", { side: "Republican Government" }),
      t("air.home", { side: "Northern Insurgent Command" })
    ]);
  });

  it("says when the score is kept on the table, and lists a row of one score as that score", () => {
    expect(airBattleView(scenario, outcome(1, [bombers], [], 3))).toMatchObject({
      clamp: "−1, counted as 0",
      score: 0
    });
    expect(airBattleView(scenario, outcome(20, [bombers], [], 0))).toMatchObject({
      clamp: "21, counted as 20",
      score: 20
    });
    const rows = [
      { aircraftLost: { attacker: 2, defender: 1 }, name: "a", support: "none", upTo: 0 },
      { aircraftLost: { attacker: 0, defender: 0 }, name: "b", support: "attacker", upTo: 20 }
    ] as const;
    expect(airBands(rows, 0).map(({ effect, hit, range }) => [range, hit, effect])).toEqual([
      [
        "0",
        true,
        [
          t("air.bandNoSupport"),
          t("air.bandAttackersLose", { count: 2 }),
          t("air.bandDefendersLose", { count: 1 })
        ].join(" ")
      ],
      ["1–20", false, [t("air.bandAttackersSupport"), t("air.bandDefendersDriven")].join(" ")]
    ]);
    const airless = { ...scenario };
    delete airless.air;
    expect(airBattleView(airless, outcome(12, [bombers], [], 3)).bands).toEqual([]);
  });

  it("says who got Air Support, who was driven off and who was lost", () => {
    const results = (...args: Parameters<typeof outcome>) => airBattleView(scenario, outcome(...args)).results;
    const defending = [
      plane("north-leon-recon", "support", 1, 3, north),
      plane("south-ju52-bombers", "support", 1, 4, north)
    ];
    const wins = "Republican Government got Air Support, +3 × 2 aircraft = +6 on the attack roll.";
    expect(results(19, [bombers, fighters], [], 3)).toEqual([wins]);
    expect(results(13, [bombers, fighters], [plane("north-leon-recon", "patrol", 2, 0, north)], 0)).toEqual([
      wins,
      t("air.driven", { side: "Northern Insurgent Command" })
    ]);
    // The attacker commands the air: the defender loses its weakest in the air, and the rest are driven off.
    const [recon, junkers] = ["north-leon-recon", "south-ju52-bombers"].map((id) => unitName(scenario, unit(id)));
    expect(results(20, [bombers, fighters], defending, 0)).toEqual([
      wins,
      `Northern Insurgent Command lost ${String(junkers)}, shot down.`,
      t("air.drivenOther", { side: "Northern Insurgent Command" }),
      t("air.noSupportGiven", { side: "Northern Insurgent Command" })
    ]);
    expect(results(20, [bombers, fighters], [defending[0]!], 0)).toEqual([
      wins,
      `Northern Insurgent Command lost ${String(recon)}, shot down.`
    ]);
    const lost = `Republican Government lost ${unitName(scenario, bombers.unitId)}, shot down.`;
    expect(results(3, [bombers], [], 3)).toEqual([lost, t("air.wonNoSupport", { side: "Northern Insurgent Command" })]);
    expect(results(5, [bombers], defending, 0)).toEqual([
      t("air.driven", { side: "Republican Government" }),
      t("air.noSupportGiven", { side: "Republican Government" }),
      t("air.supportDefence", { sides: "Northern Insurgent Command", sum: "+7 from 2 aircraft" })
    ]);
    // A side can be two factions: each is named by its own aircraft.
    const allied = [
      plane("north-leon-recon", "support", 1, 3, north),
      plane("south-ju52-bombers", "support", 1, 4, faction("south"))
    ];
    expect(results(5, [bombers], allied, 0)[2]).toBe(
      t("air.supportDefence", {
        sides: "Northern Insurgent Command and Southern Insurgent Command",
        sum: "+7 from 2 aircraft"
      })
    );
    expect(results(13, [bombers, fighters], allied, 0).slice(1)).toEqual([
      t("air.driven", { side: "Northern Insurgent Command" }),
      t("air.noSupportGiven", { side: "Northern Insurgent Command" }),
      t("air.driven", { side: "Southern Insurgent Command" }),
      t("air.noSupportGiven", { side: "Southern Insurgent Command" })
    ]);
    const patrol = plane("rep-ni52-fighters", "patrol", 2, 0);
    expect(results(15, [patrol], [plane("north-leon-recon", "patrol", 2, 0, north)], 0)).toEqual([
      t("air.wonNoSupport", { side: "Republican Government" }),
      t("air.driven", { side: "Northern Insurgent Command" })
    ]);
    // An aircraft that adds nothing to its side's roll has no line.
    expect(airBattleView(scenario, outcome(12, [{ ...bombers, airRoll: 0 }], [], 3)).ledger.rows).toHaveLength(1);
  });

  it("finds a battle's air battle by its territory and attacker; meetings have none", () => {
    const air = outcome(12, [bombers], [], 3);
    const battle = {
      attackerFactionId: republic,
      kind: "battle",
      site: { kind: "assault", territoryId: target }
    } as unknown as BattleOutcome;
    expect(airBattleFor([air], battle)).toBe(air);
    expect(airBattleFor([air], { ...battle, attackerFactionId: north })).toBeUndefined();
    expect(
      airBattleFor([air], {
        ...battle,
        site: { between: [target, territory("madrid")], kind: "meeting" }
      } as unknown as BattleOutcome)
    ).toBeUndefined();
  });

  it("draws the die, the ledger, the score, the table and the result", () => {
    const { rerender } = render(<BattleAir air={outcome(12, [bombers, fighters], [], 3)} scenario={scenario} />);
    const section = screen.getByRole("region", { name: "Air battle" });
    expect(within(section).getByText("Die roll 12")).toBeInTheDocument();
    expect(within(section).getByRole("table", { name: "Die modifiers" })).toBeVisible();
    expect(section.querySelectorAll("[aria-current]")).toHaveLength(1);
    expect(section.querySelector("[aria-current]")).toHaveTextContent("Contested sky");
    expect(section.querySelector(".battle-outcome")).toHaveTextContent("Outcome: 12");
    expect(within(section).getByText(t("air.home", { side: "Republican Government" }))).toBeVisible();
    rerender(<BattleAir air={outcome(1, [bombers], [], 3)} scenario={scenario} />);
    expect(screen.getByText("(−1, counted as 0)")).toBeVisible();
  });
});

describe("the battle card in a turn", () => {
  const aaId = raisedUnitId(north, "anti-air-battery" as UnitTypeId, 1);
  const raised: RaisedUnitDefinition = {
    factionId: north,
    fullStrength: 300,
    id: aaId,
    type: "anti-air-battery" as UnitTypeId
  };
  const start = initialGameState(scenario);
  const state: GameState = {
    ...start,
    raised: { ...start.raised, [raised.id]: raised },
    units: {
      ...start.units,
      [raised.id]: {
        factionId: north,
        fatigue: 0,
        id: raised.id,
        morale: { demoralized: false, quietTurns: 0 },
        strength: 300,
        territoryId: target
      }
    }
  };
  const attack = ["rep-wad-ras-1", "rep-covadonga-4", "rep-madrid-security"].map((id) =>
    move("republic", id, "madrid", "castilla-y-leon")
  );
  const support: AirMissionOrder = {
    factionId: republic,
    kind: "air-mission",
    mission: { kind: "support", territoryId: target },
    unitId: unit("rep-breguet-bombers")
  };

  it("groups the air battle with its battle and draws it above the ground battle", () => {
    const result = resolveTurn(scenario, state, [{ factionId: republic, orders: [...attack, support] }], 3);
    const air = result.outcomes.find(
      (entry): entry is Extract<TurnOutcome, { kind: "air-battle" }> => entry.kind === "air-battle"
    );
    const group = groupBattles(result.outcomes).find((entry) => entry.key === "assault:castilla-y-leon");
    expect(air).toBeDefined();
    expect(group?.battles[0]?.air).toBe(air);
  });
});
