// Spain starts with every pair of sides at war. A computer player still drafts: to a side at
// war it offers peace (a new non-aggression pact naming both), and nothing else: no clause rides
// along with the peace, and it is never an ultimatum.
import { describe, expect, it } from "vitest";
import { draftForComputers, offerable } from "../../../main/ai/diplomacy/draft";
import { atWar } from "../../../main/engine/diplomacy/trust";
import { diplomacyOf } from "../../../main/engine/diplomacy/state";
import { seededRandom } from "../../../main/engine/random";
import type { DraftBody, FactionId, GameState, ReplyBody, ResourceId } from "../../../main/engine/types";
import { initialGameState } from "../../../main/engine/resolution";
import { pactsOf } from "../../../main/engine/diplomacy/pacts";
import { ana, chatOf, newGame, send } from "../chat/support";
import { body, europeScenario, f, spainScenario, viewOf } from "./support";

const makesPeace = (body: DraftBody, a: FactionId, b: FactionId): boolean =>
  body.clauses.some(
    (clause) =>
      clause.type === "non-aggression" &&
      clause.pactId === undefined &&
      clause.members.includes(a) &&
      clause.members.includes(b)
  );
const onlyPeace = (body: DraftBody, a: FactionId, b: FactionId): boolean =>
  body.ultimatum === undefined && body.clauses.length === 1 && makesPeace(body, a, b);

const funds = "funds" as ResourceId;

describe("drafting when the game starts at war", () => {
  const spain = spainScenario();
  const start = initialGameState(spain);
  const computers = spain.factions.map((faction) => faction.id);
  const draftOn = (state: GameState, seed: number) =>
    draftForComputers({
      computers,
      history: {},
      orders: {},
      random: (index) => seededRandom(index + seed),
      scenario: spain,
      state
    });

  it("still drafts on turn 1, and each draft between sides at war is only the peace between them", () => {
    let drafted = 0;
    for (const seed of [11, 1001, 1234]) {
      const result = draftOn(start, seed);
      for (const command of result.commands) {
        if (command.kind !== "draft-treaty") continue;
        drafted += 1;
        const others = command.body.parties.filter((party) => party !== command.factionId);
        for (const other of others)
          if (atWar(diplomacyOf(start), command.factionId, other))
            expect(onlyPeace(command.body, command.factionId, other)).toBe(true);
      }
    }
    expect(drafted).toBeGreaterThan(0);
  });

  it("offers the insurgent commands peace with each other", () => {
    const bodies = [11, 1001, 1234].flatMap((seed) =>
      draftOn(start, seed).commands.flatMap((command) => (command.kind === "draft-treaty" ? [command.body] : []))
    );
    expect(bodies.some((body) => makesPeace(body, f("north"), f("south")))).toBe(true);
  });

  it("offers a side at war nothing but peace, and a side at peace anything", () => {
    const [north, south] = [f("north"), f("south")];
    const view = viewOf(spain, start, north);
    const calm = viewOf(spain, { ...start, diplomacy: { ...diplomacyOf(start), wars: [] } }, north);
    const deal = body([north, south], [{ a: north, b: south, type: "trade-agreement" }]);
    const peace = body([north, south], [{ members: [north, south], type: "non-aggression" }]);
    const join = body([north, south], [{ members: [north, south], pactId: "some-pact", type: "non-aggression" }]);
    const others = body([north, south], [{ members: [north, f("republic")], type: "non-aggression" }]);
    expect(offerable(view, north, south, deal)).toBe(false);
    expect(offerable(view, north, south, peace)).toBe(true);
    expect(offerable(view, north, south, join)).toBe(false);
    expect(offerable(view, north, south, others)).toBe(false);
    expect(offerable(calm, north, south, deal)).toBe(true);
  });

  it("offers a side at war no peace with anything bundled, and no peace as an ultimatum", () => {
    const [north, south] = [f("north"), f("south")];
    const view = viewOf(spain, start, north);
    const peace = { members: [north, south], type: "non-aggression" } as const;
    const withSubsidy = body(
      [north, south],
      [peace, { amount: 1, from: south, resourceId: funds, to: north, type: "subsidy" }]
    );
    const withTransfer = body(
      [north, south],
      [peace, { amount: 3, from: south, resourceId: funds, to: north, type: "transfer" }]
    );
    const ultimatum: DraftBody = { ...body([north, south], [peace]), ultimatum: { orders: [] } };
    const empty = body([north, south], []);
    for (const bundled of [withSubsidy, withTransfer, ultimatum, empty])
      expect(offerable(view, north, south, bundled)).toBe(false);
    expect(offerable(view, north, south, body([north, south], [peace]))).toBe(true);
  });
});

describe("the computer players on the real Europe 1805 start, with treaties already in force", () => {
  const europe = europeScenario();
  const start = initialGameState(europe);
  const computers = europe.factions.map((faction) => faction.id);
  const france = f("france");

  it("starts with France in two pacts and the Third Coalition in force", () => {
    const pacts = diplomacyOf(start).pacts ?? [];
    expect(pactsOf(start, france)).toHaveLength(2);
    expect(
      pacts.find(
        (pact) =>
          pact.type === "coalition" && pact.members.includes(f("united-kingdom")) && pact.members.includes(f("austria"))
      )?.members
    ).toContain(f("russia"));
  });

  it("drafts a turn without repeating a treaty in force, and offers a side at war only peace", () => {
    let drafted = 0;
    for (const seed of [3, 17]) {
      const result = draftForComputers({
        computers,
        history: {},
        orders: {},
        random: (index) => seededRandom(index + seed),
        scenario: europe,
        state: start
      });
      const held = diplomacyOf(start).treaties.map((treaty) => JSON.stringify(treaty.clauses));
      for (const command of result.commands) {
        if (command.kind !== "draft-treaty") continue;
        drafted += 1;
        expect(held).not.toContain(JSON.stringify(command.body.clauses));
        for (const other of command.body.parties)
          if (other !== command.factionId && atWar(diplomacyOf(start), command.factionId, other))
            expect(onlyPeace(command.body, command.factionId, other)).toBe(true);
      }
      expect(diplomacyOf(result.state).treaties).toEqual(diplomacyOf(start).treaties);
    }
    expect(drafted).toBeGreaterThan(0);
  });

  it("answers a question about friends from a side bound by the starting treaties", () => {
    const record = send(europe, newGame(europe, ["united-kingdom"]), ana, {
      channel: "pair:france:united-kingdom",
      factionId: f("united-kingdom"),
      intent: "friend",
      kind: "chat-ask"
    });
    const reply = chatOf(record)
      .channels.flatMap((channel) => channel.messages)
      .find((message) => message.kind === "reply");
    expect(reply).toMatchObject({ author: france });
    expect((reply?.body as ReplyBody).intent).toBe("friend");
  });
});
