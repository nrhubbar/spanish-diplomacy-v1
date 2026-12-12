import { describe, expect, it } from "vitest";
import { targetsFor } from "../../main/engine/actions";
import { generateComputerSubmission } from "../../main/ai/computerPlayer";
import { holdOnly } from "../../main/ai/stance";
import { adviseComputer } from "../../main/ai/diplomacy/advice";
import { battleModifiers, fightingSide } from "../../main/engine/d20/modifiers";
import { diplomacyOf } from "../../main/engine/diplomacy/state";
import { initialGameState } from "../../main/engine/resolution";
import type {
  BattleOutcome,
  CityId,
  FactionId,
  GameState,
  Order,
  Scenario,
  TerritoryId,
  UnitId
} from "../../main/engine/types";
import { citiesIn } from "../../main/engine/lookup";
import { evaluateVictory, goalHolds } from "../../main/engine/victory";
import { applyCommand, createGame, drawEntropy } from "../../main/game/service";
import type { GameId, GameRecord, PlayerId } from "../../main/game/types";
import { scenarioFiles } from "../../server/turn/scenarioFiles";
import { seededEntropy } from "../../sim/entropy";
import { body, funds, signed, turn } from "../diplomacy/fixture";
import { faction, shippedRegistry, spainId } from "../support/support";

const tutorialId = "spanish-civil-war-1936-tutorial" as Scenario["id"];
const tutorial = shippedRegistry().require(tutorialId).scenario;
const opening = initialGameState(tutorial);
const [republic, north, south] = [faction("republic"), faction("north"), faction("south")];
const territory = (id: string): TerritoryId => id as TerritoryId;

const groundOf = (factionId: FactionId): readonly string[] =>
  tutorial.units
    .filter((unit) => unit.factionId === factionId && tutorial.index.unitTypes.get(unit.type)?.kind === "ground")
    .map((unit) => unit.id);

describe("the tutorial package", () => {
  it("loads, shares Spain's map, and is not listed", () => {
    const registry = shippedRegistry();
    expect(registry.problems).toEqual([]);
    expect(registry.require(tutorialId).map.id).toBe(registry.require(spainId).map.id);
    const listed = registry.list().filter((summary) => summary.listed);
    expect(listed.map((summary) => summary.id)).not.toContain(tutorialId);
    expect(listed[0]?.id).toBe(spainId);
  });

  it("is not given to the server", () => {
    expect(Object.keys(scenarioFiles)).not.toContain(tutorialId);
    expect(Object.keys(scenarioFiles)).toContain(spainId);
  });

  it("opens the North and South weakened, with the North sharing no ground with the Republic", () => {
    expect(groundOf(north)).toHaveLength(5);
    expect(groundOf(south)).toHaveLength(4);
    const republicGround = new Set(
      Object.values(opening.units)
        .filter((u) => u.factionId === republic)
        .map((u) => u.territoryId)
    );
    const shared = Object.values(opening.units).filter(
      (u) => u.factionId === north && republicGround.has(u.territoryId)
    );
    expect(shared).toEqual([]);
  });

  it("gives the Republic the roll bonus in every battle, attacking and defending", () => {
    const bare = [...tutorial.index.territories.keys()].find(
      (id) =>
        citiesIn(tutorial, id).every((city) => opening.cityControl[city.id] !== republic) && id !== territory("madrid")
    ) as TerritoryId;
    const sides = (attacker: FactionId) => ({
      context: {
        attackerFactionId: attacker,
        defenderFactionIds: [attacker === republic ? north : republic],
        diggingIn: false
      },
      attacker: { role: "attack" as const, side: fightingSide(tutorial, opening, [], "attack"), units: [] },
      defender: { role: "defence" as const, side: fightingSide(tutorial, opening, [], "defence"), units: [] }
    });
    const attack = sides(republic);
    const attacking = battleModifiers(
      tutorial,
      opening,
      undefined,
      { ...attack.context, territoryId: bare },
      attack.attacker,
      attack.defender
    );
    expect(attacking).toContainEqual(expect.objectContaining({ kind: "faction", role: "attack", roll: 3 }));
    const defend = sides(north);
    const defending = battleModifiers(
      tutorial,
      opening,
      undefined,
      { ...defend.context, territoryId: bare },
      defend.attacker,
      defend.defender
    );
    expect(defending).toContainEqual(expect.objectContaining({ kind: "faction", role: "defence", roll: -3 }));
  });

  it("is won by the Republic holding Sevilla and Córdoba, which ends the game", () => {
    expect(goalHolds(tutorial, opening, republic)).toBe(false);
    expect(evaluateVictory(tutorial, opening)).toBeUndefined();
    const won: GameState = {
      ...opening,
      cityControl: { ...opening.cityControl, ["seville" as CityId]: republic, ["cordoba" as CityId]: republic }
    };
    // Only from the end of turn 3: the two cities held earlier do not end the game.
    for (const early of [1, 2]) {
      expect(goalHolds(tutorial, { ...won, turnNumber: early }, republic)).toBe(false);
      expect(evaluateVictory(tutorial, { ...won, turnNumber: early })).toBeUndefined();
    }
    for (const late of [3, 4]) {
      const held = { ...won, turnNumber: late };
      expect(goalHolds(tutorial, held, republic)).toBe(true);
      const result = evaluateVictory(tutorial, held);
      expect(result?.ended).toBe("goal");
      expect(result?.factionIds).toEqual([republic]);
    }
  });

  it("lets the Republic's bombers fly Air Support over Andalucía on turn 1", () => {
    const offers = targetsFor(
      tutorial,
      opening,
      republic,
      { kind: "fly", mission: "support", unitId: "rep-breguet-bombers" as UnitId },
      []
    );
    const andalucia = offers.find(
      (o) => o.target.kind === "territory" && o.target.territoryId === territory("andalucia")
    );
    expect(andalucia?.availability.ok).toBe(true);
  });
});

describe("the passive sides", () => {
  const ana = "ana" as PlayerId;
  it("never attack when the computer plays every seat", () => {
    let record: GameRecord = createGame(
      tutorial,
      {
        gameId: "tutorial" as GameId,
        scenarioVersion: "v",
        seats: { [republic]: { kind: "computer" }, [north]: { kind: "computer" }, [south]: { kind: "computer" } },
        timerMinutes: 0
      },
      0,
      seededEntropy(3)()
    );
    for (let played = 0; played < 5 && record.status === "planning"; played += 1) {
      for (const side of [north, south]) {
        const planned = generateComputerSubmission(tutorial, record.state, side, () => 0.3).orders;
        expect(holdOnly(tutorial, record.state, side, planned)).toEqual(planned);
      }
      const result = applyCommand(
        tutorial,
        record,
        ana,
        { kind: "advance", turnNumber: record.state.turnNumber },
        0,
        drawEntropy(seededEntropy(played + 11))
      );
      if (!result.ok) throw new Error(JSON.stringify(result));
      record = result.record;
      const battles = (record.turns.at(-1)?.outcomes ?? []).filter((o): o is BattleOutcome => o.kind === "battle");
      expect(battles.filter((b) => b.attackerFactionId === north || b.attackerFactionId === south)).toEqual([]);
    }
  });

  it("have orders dropped that raid, or move into ground they do not control", () => {
    const own = { id: "north-san-marcial-22" as UnitId };
    const from = opening.units[own.id]?.territoryId as TerritoryId;
    const move = (to: string, legs?: readonly { kind: "land"; to: string }[]): Order => ({
      factionId: north,
      from,
      kind: "move",
      to: territory(to),
      unitId: own.id,
      ...(legs ? { legs: legs.map((l) => ({ ...l, to: territory(l.to) })) } : {})
    });
    const air = (mission: object): Order =>
      ({ factionId: north, kind: "air-mission", mission, unitId: "north-leon-recon" as UnitId }) as Order;
    const kept = [
      move("galicia"),
      air({ kind: "recon", territoryId: "madrid" }),
      air({ kind: "patrol", territoryId: "navarra" }),
      air({ kind: "support", territoryId: "navarra" })
    ];
    expect(holdOnly(tutorial, opening, north, kept)).toEqual(kept);
    const dropped = [
      move("madrid"),
      move("galicia", [{ kind: "land", to: "madrid" }]),
      air({ kind: "support", territoryId: "madrid" })
    ];
    expect(holdOnly(tutorial, opening, north, dropped)).toEqual([]);
    const raid = air({ kind: "raid", subTerritoryId: "madrid" });
    expect(holdOnly(tutorial, opening, north, [raid])).toEqual([]);
  });

  it("refuse to take an attack on as their own duty, though they sign a peace", () => {
    const attack = body(
      [republic, north],
      [{ attackers: [republic, north], territoryId: territory("andalucia"), turn: 2, type: "joint-attack" }],
      6
    );
    expect(adviseComputer(tutorial, opening, north, attack, republic).verdict).toBe("refuse");
    const raid = body(
      [republic, north],
      [
        {
          action: { kind: "raid", territoryId: territory("andalucia") },
          actor: north,
          amount: 5,
          payer: republic,
          resourceId: funds,
          turn: 2,
          type: "act-for-me"
        }
      ],
      6
    );
    expect(adviseComputer(tutorial, opening, north, raid, republic).verdict).toBe("refuse");
  });

  it("sign a peace with the Republic, and it starts no crisis", () => {
    const peace = body([republic, north], [{ members: [republic, north], type: "non-aggression" }], 6);
    expect(adviseComputer(tutorial, opening, north, peace, republic).verdict).toBe("sign");
    const result = turn(tutorial, signed(tutorial, opening, republic, peace));
    expect(diplomacyOf(result.finalState).treaties.length).toBeGreaterThan(0);
    const crises = result.outcomes.flatMap((o) => (o.kind === "battle-story" ? (o.crises ?? []) : []));
    expect(crises).toEqual([]);
  });
});
