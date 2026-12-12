import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { cast, expectShape, type Player } from "../support/driver";
import { expectRefusal, spain } from "../support/game";
import { chatReply } from "../support/schemas";
import { currentTarget } from "../support/target";

/**
 * Display names: unique ignoring case, refused with a reason when they break the rules or the
 * blocklist, freed when changed, and shown on the host and on the seats people hold. A name is
 * kept for good, so each run's names carry a tag of its own (a deployed stage is shared by runs).
 */
const target = currentTarget();
const tag = randomBytes(3).toString("hex");

const profile = z.strictObject({ name: z.string().optional() });
const nameOf = async (player: Player): Promise<string | undefined> =>
  expectShape(await player.call("GetProfile"), profile).name;

/** The game as this suite reads it: loose about all else, since the shared schemas know nothing of names. */
const seatOf = z.looseObject({ factionId: z.string(), name: z.string().optional() });
const gameOf = z.looseObject({
  chat: z
    .looseObject({
      channels: z.array(z.looseObject({ messages: z.array(z.looseObject({ author: z.string(), body: z.unknown() })) }))
    })
    .optional(),
  gameId: z.string(),
  hostName: z.string().optional(),
  inviteCode: z.string().optional(),
  seats: z.array(seatOf)
});
const named = z.looseObject({ game: gameOf });
const listed = z.looseObject({ games: z.array(gameOf) });

describe.skipIf(target.capabilities.maxActors < 2)("display names", () => {
  it("starts with no name, takes one trimmed and single-spaced, and answers it back", async () => {
    const [ana] = cast(target, "names-set", ["ana"]) as [Player];
    expect(await nameOf(ana)).toBeUndefined();
    const set = await ana.call("SetName", { name: `  Ana   ${tag}  ` });
    expect(set.status).toBe(200);
    expect(set.body).toEqual({ name: `Ana ${tag}` });
    expect(await nameOf(ana)).toBe(`Ana ${tag}`);
  });

  it("refuses a name another person holds, whatever its case, and one that is not a name", async () => {
    const [ana, bea] = cast(target, "names-taken", ["ana", "bea"]) as [Player, Player];
    expect((await ana.call("SetName", { name: `Cleo ${tag}` })).status).toBe(200);
    expectRefusal(await bea.call("SetName", { name: `CLEO ${tag.toUpperCase()}` }), "name-taken");
    for (const bad of ["ab", "x".repeat(21), "Ana_!", "   "])
      expectRefusal(await bea.call("SetName", { name: bad }), "name-invalid");
    expectRefusal(await bea.call("SetName", { name: "Mr Fuck" }), "name-blocked");
    expectRefusal(await bea.call("SetName", { name: "Mr F-u-c-k" }), "name-blocked");
    expect(await nameOf(bea)).toBeUndefined();
  });

  it("frees the old name when it is changed, and lets its holder change only the case", async () => {
    const [ana, bea] = cast(target, "names-change", ["ana", "bea"]) as [Player, Player];
    const first = `Dora ${tag}`;
    expect((await ana.call("SetName", { name: first })).status).toBe(200);
    expect((await ana.call("SetName", { name: first.toUpperCase() })).status).toBe(200);
    expect(await nameOf(ana)).toBe(first.toUpperCase());
    expectRefusal(await bea.call("SetName", { name: first.toLowerCase() }), "name-taken");
    expect((await ana.call("SetName", { name: `Edna ${tag}` })).status).toBe(200);
    expect(await bea.call("SetName", { name: first.toLowerCase() })).toMatchObject({ status: 200 });
  });

  it("shows on the host and the seats of a lobby, and beside the chat line a seat said", async () => {
    const [ana, bea] = cast(target, "names-lobby", ["ana", "bea"]) as [Player, Player];
    expect((await ana.call("SetName", { name: `Fran ${tag}` })).status).toBe(200);
    const made = expectShape(
      await ana.createGame({ factionId: "republic", scenarioId: spain, timerMinutes: 0 }),
      named
    ).game;
    const inviteCode = made.inviteCode ?? "";
    expect(made.hostName).toBe(`Fran ${tag}`);
    const taken = await bea.associateSeat({ factionId: "north", gameId: made.gameId, inviteCode });
    const seen = expectShape(taken, named).game;
    expect(seen.hostName).toBe(`Fran ${tag}`);
    // Bea has no name yet: her seat carries none, Ana's carries hers.
    expect(seen.seats.find((seat) => seat.factionId === "republic")?.name).toBe(`Fran ${tag}`);
    expect(seen.seats.find((seat) => seat.factionId === "north")?.name).toBeUndefined();

    expect((await bea.call("SetName", { name: `Gus ${tag}` })).status).toBe(200);
    const line = "Good evening, everyone.";
    expectShape(
      await bea.call("ChatSay", {
        channel: "table",
        factionId: "north",
        gameId: made.gameId,
        text: line,
        turnNumber: 1
      }),
      chatReply
    );
    const asHost = expectShape(await ana.call("GetGame", { factionId: "republic", gameId: made.gameId }), named).game;
    const said = asHost.chat?.channels.flatMap((channel) => channel.messages).find((message) => message.body === line);
    expect(said?.author).toBe("north");
    expect(asHost.seats.find((seat) => seat.factionId === said?.author)?.name).toBe(`Gus ${tag}`);
    // The games list carries the host's name too.
    const mine = expectShape(await bea.listGames(), listed).games;
    expect(mine.find((game) => game.gameId === made.gameId)?.hostName).toBe(`Fran ${tag}`);
    await ana.deleteGame({ gameId: made.gameId });
  });
});
