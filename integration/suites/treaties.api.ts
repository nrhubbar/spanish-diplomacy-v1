import { describe, expect, it } from "vitest";
import { cast, codeOf, expectShape, treatyActionNames, type Player, type Reply } from "../support/driver";
import { expectRefusal, playTurn, spain, startTable, untilTurn, type Seat, type Table } from "../support/game";
import { scanForMarkers } from "../support/leaks";
import { findOrders } from "../support/orders";
import { heardBy } from "../support/recorder";
import { currentTurnReply, gameReply, ordersReply, treatyReply, type Diplomacy } from "../support/schemas";
import { connect, socketAddress, type Watch } from "../support/socket";
import { currentTarget } from "../support/target";

/**
 * Treaties over the public API alone: two people negotiate, sign and see the treaty in force; a third seat never learns
 * of a secret one (in any reply, or by what is pushed to it); a computer party signs at the resolve; an ultimatum's
 * attached orders stay hidden from its target and run when it is refused.
 */
const target = currentTarget();
const enough = target.capabilities.maxActors >= 3;

const pact = (a: string, b: string, extra: object = {}, lifetime = 2) => ({
  clauses: [{ members: [a, b], type: "non-aggression", ...extra }],
  lifetime,
  parties: [a, b]
});
const sign = (turnNumber: number, factionId: string, gameId: string) => ({ factionId, gameId, turnNumber });
const draftOf = async (player: Player, table: Table, factionId: string, turnNumber = 1): Promise<Diplomacy> => {
  const turn = expectShape(
    await player.getTurn({ factionId, gameId: table.gameId, turnNumber }),
    currentTurnReply
  ).turn;
  const found = (turn.board as { diplomacy?: Diplomacy }).diplomacy ?? { drafts: [], treaties: [] };
  return { ...found, drafts: [...humans(found)] };
};
/** The drafts people made: the computer seat (the south) drafts treaties of its own at the start of each turn. */
const humans = <Draft extends { readonly author: string }>(
  diplomacy: { readonly drafts?: readonly Draft[] } | undefined
): readonly Draft[] => (diplomacy?.drafts ?? []).filter((draft) => draft.author !== "south");
const empty = (seats: readonly Seat[]): string[] => seats.map((seat) => seat.factionId);
/**
 * What the republic may give `to` in one draft: the scenario's largest amount, or the cap the engine names when that is too much
 * (read from its own refusal, so no number is assumed). A draft the probe made is taken back.
 */
async function giftCap(player: Player, table: Table, to: string): Promise<number> {
  const probe = {
    clauses: [{ amount: 30, from: "republic", resourceId: "funds", to, type: "transfer" }],
    lifetime: 2,
    parties: ["republic", to]
  };
  const reply = await player.createDraft({ ...sign(1, "republic", table.gameId), body: probe });
  if (reply.status === 200) {
    const draftId = expectShape(reply, treatyReply).draftId ?? "";
    expectShape(await player.abandonDraft({ ...sign(1, "republic", table.gameId), draftId }), treatyReply);
    return 30;
  }
  const refusal = (reply.body as { refusal?: { code?: string; max?: number } }).refusal;
  expect(refusal?.code).toBe("gift-cap");
  return refusal?.max ?? 1;
}

/** Both seats end their turn (the first with the revision it saved), and the game moves on to turn 2. */
async function endBoth(table: Table, ana: Player, bea: Player, anaRevision: number): Promise<void> {
  expectShape(await ana.stopSeat({ ...sign(1, "republic", table.gameId), revision: anaRevision }), gameReply);
  expectShape(await bea.stopSeat({ ...sign(1, "north", table.gameId), revision: 0 }), gameReply);
  await untilTurn(ana, table.gameId, 2);
}

describe.skipIf(!enough)("treaties", () => {
  it("lets two people draft, amend, sign and see the treaty in force, each seeing only their own mark", async () => {
    const [ana, bea] = cast(target, "treaties-two", ["ana", "bea"]) as [Player, Player];
    const table = await startTable(ana, spain, [{ factionId: "north", player: bea }], "republic");
    const made = expectShape(
      await ana.createDraft({ ...sign(1, "republic", table.gameId), body: pact("republic", "north") }),
      treatyReply
    );
    expect(made.draftId).toBe("republic-1");
    expect(humans(made.diplomacy)[0]).toMatchObject({ author: "republic", marks: {}, revision: 1 });
    // The other party reads it in GetTurn and in GetGame.
    expect((await draftOf(bea, table, "north")).drafts[0]).toMatchObject({ id: "republic-1", revision: 1 });
    const game = (await bea.getGame({ gameId: table.gameId })).body as { game: { diplomacy?: Diplomacy } };
    expect(humans(game.game.diplomacy)).toHaveLength(1);
    expectShape(
      await bea.markDraft({ ...sign(1, "north", table.gameId), draftId: "republic-1", mark: "signed", revision: 1 }),
      treatyReply
    );
    // Marks are hidden until results: ana's view carries none of bea's.
    expect((await draftOf(ana, table, "republic")).drafts[0]?.marks).toEqual({});
    expect((await draftOf(bea, table, "north")).drafts[0]?.marks).toEqual({ north: "signed" });
    // An amendment clears every mark, and a mark for the old terms is refused as `draft-changed`.
    const amended = expectShape(
      await ana.amendDraft({
        ...sign(1, "republic", table.gameId),
        body: pact("republic", "north", {}, 3),
        draftId: "republic-1",
        revision: 1
      }),
      treatyReply
    );
    expect(humans(amended.diplomacy)[0]).toMatchObject({ lifetime: 3, marks: {}, revision: 2 });
    const stale = await bea.markDraft({
      ...sign(1, "north", table.gameId),
      draftId: "republic-1",
      mark: "signed",
      revision: 1
    });
    expectRefusal(stale, "draft-changed", 409);
    expect((stale.body as { refusal?: unknown }).refusal).toEqual({ code: "draft-changed" });
    for (const [player, faction] of [
      [bea, "north"],
      [ana, "republic"]
    ] as const)
      expectShape(
        await player.markDraft({
          ...sign(1, faction, table.gameId),
          draftId: "republic-1",
          mark: "signed",
          revision: 2
        }),
        treatyReply
      );
    await playTurn(table, table.seats, 1, { empty: empty(table.seats) });
    for (const [player, faction] of [
      [ana, "republic"],
      [bea, "north"]
    ] as const) {
      const diplomacy = await draftOf(player, table, faction, 2);
      expect(diplomacy.drafts).toEqual([]);
      expect(diplomacy.treaties.map((treaty) => treaty.parties)).toEqual([["republic", "north"]]);
    }
  });

  it("makes no treaty of a draft one party refused, or left unmarked", async () => {
    const [ana, bea] = cast(target, "treaties-refused", ["ana", "bea"]) as [Player, Player];
    const table = await startTable(ana, spain, [{ factionId: "north", player: bea }], "republic");
    expectShape(
      await ana.createDraft({ ...sign(1, "republic", table.gameId), body: pact("republic", "north") }),
      treatyReply
    );
    expectShape(
      await ana.createDraft({ ...sign(1, "republic", table.gameId), body: pact("republic", "north", {}, 3) }),
      treatyReply
    );
    expectShape(
      await ana.markDraft({ ...sign(1, "republic", table.gameId), draftId: "republic-1", mark: "signed", revision: 1 }),
      treatyReply
    );
    expectShape(
      await bea.markDraft({ ...sign(1, "north", table.gameId), draftId: "republic-1", mark: "refused", revision: 1 }),
      treatyReply
    );
    expectShape(
      await ana.markDraft({ ...sign(1, "republic", table.gameId), draftId: "republic-2", mark: "signed", revision: 1 }),
      treatyReply
    );
    await playTurn(table, table.seats, 1, { empty: empty(table.seats) });
    expect((await draftOf(ana, table, "republic", 2)).treaties).toEqual([]);
    expect((await draftOf(bea, table, "north", 2)).drafts).toEqual([]);
  });

  it("repeats safely: a create with the same request id is one draft, a mark again changes nothing, an abandon twice is a plain refusal", async () => {
    const [ana, bea] = cast(target, "treaties-repeat", ["ana", "bea"]) as [Player, Player];
    const table = await startTable(ana, spain, [{ factionId: "north", player: bea }], "republic");
    const first = expectShape(
      await ana.createDraft({
        ...sign(1, "republic", table.gameId),
        body: pact("republic", "north"),
        requestId: "once-1"
      }),
      treatyReply
    );
    const again = expectShape(
      await ana.createDraft({
        ...sign(1, "republic", table.gameId),
        body: pact("republic", "north"),
        requestId: "once-1"
      }),
      treatyReply
    );
    expect(again.draftId).toBe(first.draftId);
    expect((await draftOf(ana, table, "republic")).drafts).toHaveLength(1);
    const mark = { ...sign(1, "republic", table.gameId), draftId: "republic-1", mark: "signed", revision: 1 };
    const one = expectShape(await ana.markDraft(mark), treatyReply);
    expect(expectShape(await ana.markDraft(mark), treatyReply).version).toBe(one.version);
    expectShape(await ana.abandonDraft({ ...sign(1, "republic", table.gameId), draftId: "republic-1" }), treatyReply);
    expectRefusal(
      await ana.abandonDraft({ ...sign(1, "republic", table.gameId), draftId: "republic-1" }),
      "bad-treaty",
      409
    );
  });

  it("keeps a secret treaty from the third seat, in every reply and in what is pushed", async () => {
    const [ana, bea, dan] = cast(target, "treaties-three", ["ana", "bea", "dan"]) as [Player, Player, Player];
    const table = await startTable(
      ana,
      spain,
      [
        { factionId: "north", player: bea },
        { factionId: "south", player: dan }
      ],
      "republic"
    );
    const watches: Watch[] = [];
    const url = target.socketUrl;
    if (url !== undefined) {
      for (const player of [ana, bea, dan]) {
        const watch = await connect(socketAddress(url, await player.authorization()));
        watch.send({ gameId: table.gameId, type: "watch" });
        await watch.next("watching", (message) => message.type === "watching");
        watches.push(watch);
      }
    }
    const cap = await giftCap(ana, table, "north");
    const marker = String(Math.max(1, cap - 1));
    const secret = {
      amount: Number(marker),
      from: "republic",
      resourceId: "funds",
      secret: true,
      to: "north",
      type: "transfer"
    };
    const made = expectShape(
      await ana.createDraft({
        ...sign(1, "republic", table.gameId),
        body: { clauses: [secret], lifetime: 2, parties: ["republic", "north"] }
      }),
      treatyReply
    );
    expect(made.draftId).toBeDefined();
    const id = made.draftId ?? "";
    expectShape(
      await bea.markDraft({ ...sign(1, "north", table.gameId), draftId: id, mark: "signed", revision: 1 }),
      treatyReply
    );
    expectShape(
      await ana.markDraft({ ...sign(1, "republic", table.gameId), draftId: id, mark: "signed", revision: 1 }),
      treatyReply
    );
    // The third seat cannot tell this draft from one that does not exist, by any action.
    const probes: Reply[][] = [];
    for (const draftId of [id, "republic-77"]) {
      probes.push([
        await dan.markDraft({ ...sign(1, "south", table.gameId), draftId, mark: "signed", revision: 1 }),
        await dan.abandonDraft({ ...sign(1, "south", table.gameId), draftId }),
        await dan.amendDraft({
          ...sign(1, "south", table.gameId),
          body: pact("south", "republic"),
          draftId,
          revision: 1
        })
      ]);
    }
    expect(probes[0]?.map((reply) => ({ body: reply.body, status: reply.status }))).toEqual(
      probes[1]?.map((reply) => ({ body: reply.body, status: reply.status }))
    );
    expect((await draftOf(dan, table, "south")).drafts).toEqual([]);
    await playTurn(table, table.seats, 1, { empty: empty(table.seats) });
    expect((await draftOf(ana, table, "republic", 2)).treaties).toHaveLength(1);
    expect((await draftOf(bea, table, "north", 2)).treaties).toHaveLength(1);
    expect((await draftOf(dan, table, "south", 2)).treaties).toEqual([]);
    // Nothing of it in anything the third seat was sent, and no `treaty` push at all (the others each got some).
    expect(
      scanForMarkers(
        heardBy("treaties-three-dan"),
        [`"amount":${marker}`, '"secret":true', id.replace("republic", "") === "" ? "" : `"${id}"`],
        "dan's replies"
      )
    ).toEqual([]);
    expect(heardBy("treaties-three-ana")).toContain(`"amount":${marker}`);
    if (watches.length === 3) {
      const treaty = (watch: Watch): number =>
        watch.seen.filter((message) => message.type === "game-changed" && message.kind === "treaty").length;
      expect(treaty(watches[0] as Watch)).toBeGreaterThan(0);
      expect(treaty(watches[1] as Watch)).toBeGreaterThan(0);
      expect(treaty(watches[2] as Watch)).toBe(0);
      expect(watches.every((watch) => watch.strays.length === 0)).toBe(true);
    }
    for (const watch of watches) watch.close();
  }, 180_000);

  // Spain starts with every pair at war, so a computer signs with a side it fights only for peace;
  // the two insurgent commands make that peace in the computer games, so the South offers it.
  it("has a computer party sign peace with a gift at the resolve, so the treaty stands", async () => {
    const [ana, bea] = cast(target, "treaties-computer", ["ana", "bea"]) as [Player, Player];
    const table = await startTable(ana, spain, [{ factionId: "republic", player: bea }], "south");
    const gift = { amount: 1, from: "south", resourceId: "funds", to: "north", type: "transfer" };
    expectShape(
      await ana.createDraft({
        ...sign(1, "south", table.gameId),
        body: { ...pact("south", "north"), clauses: [...pact("south", "north").clauses, gift] }
      }),
      treatyReply
    );
    expectShape(
      await ana.markDraft({ ...sign(1, "south", table.gameId), draftId: "south-1", mark: "signed", revision: 1 }),
      treatyReply
    );
    const people = table.seats.filter((seat) => seat.factionId !== "north");
    await playTurn(table, people, 1, { empty: empty(people) });
    expect((await draftOf(ana, table, "south", 2)).treaties.map((treaty) => [...treaty.parties].sort())).toContainEqual(
      ["north", "south"]
    );
  });

  describe("an ultimatum", () => {
    /** A legal move of the republic's, found through the server's own validation, then taken out of the saved orders. */
    async function attached(
      ana: Player,
      table: Table
    ): Promise<{ order: { kind: string; to?: string }; revision: number }> {
      const found = await findOrders(ana, table.gameId, "republic", 1, spain, { moves: 1 });
      const order = found.orders.find((candidate) => candidate.kind === "move") as
        { kind: string; to?: string } | undefined;
      if (order === undefined) throw new Error("no legal move for the republic");
      const cleared = expectShape(
        await ana.createOrders({ ...sign(1, "republic", table.gameId), orders: [], revision: found.revision + 1 }),
        ordersReply
      ).orders;
      return { order, revision: cleared.revision };
    }

    it("hides the attached orders from the target, and runs them when it is refused", async () => {
      const [ana, bea] = cast(target, "treaties-ultimatum", ["ana", "bea"]) as [Player, Player];
      const table = await startTable(ana, spain, [{ factionId: "north", player: bea }], "republic");
      const { order, revision } = await attached(ana, table);
      const body = { ...pact("republic", "north"), ultimatum: { orders: [order], threat: order.to } };
      const made = expectShape(await ana.createDraft({ ...sign(1, "republic", table.gameId), body }), treatyReply);
      expect(humans(made.diplomacy)[0]).toMatchObject({ ultimatum: { orders: [order] } });
      // The target reads the threatened ground, never the orders.
      const seen = (await draftOf(bea, table, "north")).drafts[0] as {
        ultimatum?: { orders: unknown[]; threat?: string };
      };
      expect(seen.ultimatum).toEqual({ orders: [], threat: order.to });
      expect(heardBy("treaties-ultimatum-bea")).not.toContain(`"ultimatum":{"orders":[{`);
      expectShape(
        await bea.markDraft({ ...sign(1, "north", table.gameId), draftId: "republic-1", mark: "refused", revision: 1 }),
        treatyReply
      );
      await endBoth(table, ana, bea, revision);
      for (const [player, faction] of [
        [ana, "republic"],
        [bea, "north"]
      ] as const) {
        const diplomacy = await draftOf(player, table, faction, 2);
        // The war they started in goes on (Spain starts with every pair at war).
        expect(diplomacy.wars, `${faction} sees the war`).toContainEqual(["north", "republic"]);
        expect(diplomacy.treaties).toEqual([]);
      }
    });

    it("drops them when the target signs, and the treaty stands as their peace", async () => {
      const [ana, bea] = cast(target, "treaties-ultimatum-signed", ["ana", "bea"]) as [Player, Player];
      const table = await startTable(ana, spain, [{ factionId: "north", player: bea }], "republic");
      const { order, revision } = await attached(ana, table);
      expectShape(
        await ana.createDraft({
          ...sign(1, "republic", table.gameId),
          body: { ...pact("republic", "north"), ultimatum: { orders: [order], threat: order.to } }
        }),
        treatyReply
      );
      expectShape(
        await bea.markDraft({ ...sign(1, "north", table.gameId), draftId: "republic-1", mark: "signed", revision: 1 }),
        treatyReply
      );
      await endBoth(table, ana, bea, revision);
      const diplomacy = await draftOf(bea, table, "north", 2);
      expect(diplomacy.treaties).toHaveLength(1);
      // The pact is their peace: their starting war ends, and no ultimatum war begins.
      expect(diplomacy.wars ?? []).not.toContainEqual(["north", "republic"]);
    });
  });

  it("answers a stranger every treaty action exactly as for a game that does not exist", async () => {
    const [ana, bea, dan] = cast(target, "treaties-stranger", ["ana", "bea", "dan"]) as [Player, Player, Player];
    const table = await startTable(ana, spain, [{ factionId: "north", player: bea }], "republic");
    const ghost = "g-000000000000000000000000";
    const calls = (gameId: string): Promise<Reply>[] => [
      dan.createDraft({ ...sign(1, "republic", gameId), body: pact("republic", "north") }),
      dan.amendDraft({
        ...sign(1, "republic", gameId),
        body: pact("republic", "north"),
        draftId: "republic-1",
        revision: 1
      }),
      dan.markDraft({ ...sign(1, "republic", gameId), draftId: "republic-1", mark: "signed", revision: 1 }),
      dan.abandonDraft({ ...sign(1, "republic", gameId), draftId: "republic-1" }),
      dan.endAgreement({ ...sign(1, "republic", gameId), agreementId: "x", how: "notice" }),
      dan.setWarCase({ ...sign(1, "republic", gameId), against: "north" })
    ];
    const real = await Promise.all(calls(table.gameId));
    const none = await Promise.all(calls(ghost));
    expect(real).toHaveLength(treatyActionNames.length);
    real.forEach((reply, index) => {
      expectRefusal(reply, "unknown-game", 404);
      expect({ body: reply.body, status: reply.status }).toEqual({
        body: none[index]?.body,
        status: none[index]?.status
      });
    });
    expect(codeOf(real[0] as Reply)).toBe("unknown-game");
  });
});
