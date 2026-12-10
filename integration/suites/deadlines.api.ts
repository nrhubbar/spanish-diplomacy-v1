import { describe, expect, it } from "vitest";
import { codeOf, cast, expectShape, type Player, type Reply } from "../support/driver";
import { spain, startTable, turnOf, untilGame, untilTurn, type Seat, type Table } from "../support/game";
import { findOrders } from "../support/orders";
import { fastClockScale } from "../support/provided";
import { gameReply, ordersReply } from "../support/schemas";
import { currentTarget } from "../support/target";

/**
 * A timed game where one person never sends. On the local target the server behind `fastUrl` runs
 * its clock 600 times faster (scripts/dev-server.ts, DEV_CLOCK_SCALE), so the shortest real timer,
 * 10 minutes, is 1 second of turn (2 for turn 1) and the sweep runs every 2 seconds. On a deployed
 * stage there is no such clock: this suite then runs only with INTEGRATION_SLOW=1 and takes about
 * 25 minutes a game.
 */
const target = currentTarget();
const fast = target.capabilities.fastClock;
const runnable = fast || target.capabilities.realTimers;
/** Wait this long for a deadline and the sweep that follows it. */
const waitMs = fast ? 30_000 : 40 * 60_000;
const timer = 10;

describe.skipIf(!runnable)(`deadlines (${fast ? `clock x${String(fastClockScale)}` : "real clock, slow"})`, () => {
  /** A timed game of two people; ana will send, bea will not. */
  async function timedGame(label: string): Promise<{ ana: Player; bea: Player; seats: Seat[]; table: Table }> {
    const [ana, bea] = cast(target, label, ["ana", "bea"], { fast }) as [Player, Player];
    const seats: Seat[] = [
      { factionId: "republic", player: ana },
      { factionId: "north", player: bea }
    ];
    return { ana, bea, seats, table: await startTable(ana, spain, [seats[1] as Seat], "republic", timer) };
  }

  it("states the deadline of a timed turn, and none for an untimed game", async () => {
    const { ana, table } = await timedGame("deadline-shown");
    const game = await untilGame(ana, table.gameId, "a deadline", (view) => view.deadline !== undefined);
    expect(game.timerMinutes).toBe(timer);
    if (!fast)
      expect(
        Math.abs((game.deadline ?? 0) - (Date.now() + 2 * timer * 60_000)),
        "turn 1 has twice the time"
      ).toBeLessThan(2 * 60_000);
    const untimed = await startTable(ana, spain, [], "republic", 0);
    expect((await untilGame(ana, untimed.gameId, "an untimed game", () => true)).deadline).toBeUndefined();
    const clock = (await turnOf(ana, table.gameId, "republic", 1)).clock;
    expect(clock?.budgetMs).toBe(2 * timer * 60_000);
    expect(clock?.runningSince, "the clock runs from the turn's start").toBeTypeOf("number");
  });

  it(
    "resolves the turn at the deadline with the saved orders standing, and refuses orders after it",
    async () => {
      // The refusal can only be seen between the deadline and the sweep that resolves the turn; if the
      // sweep got there first (it can, by a moment), play the check again with a fresh game.
      let refused = false;
      for (let attempt = 0; attempt < 6 && !refused; attempt += 1) {
        const { ana, bea, table } = await timedGame(`deadline-${String(attempt)}`);
        const sent = await findOrders(ana, table.gameId, "republic", 1, spain, { moves: 2 });
        expectShape(
          await ana.stopSeat({ factionId: "republic", gameId: table.gameId, revision: sent.revision, turnNumber: 1 }),
          gameReply
        );
        // bea saves orders and never ends her turn.
        const saved = await findOrders(bea, table.gameId, "north", 1, spain, { moves: 2 });
        expect(saved.orders.length).toBeGreaterThan(0);
        expect(
          (await untilGame(bea, table.gameId, "a deadline", (view) => view.deadline !== undefined)).turnNumber
        ).toBe(1);
        if (!fast)
          await untilGame(
            bea,
            table.gameId,
            "the deadline to pass",
            (view) => (view.deadline ?? Infinity) <= Date.now(),
            { timeoutMs: waitMs }
          );

        // Keep trying to save: every try before the deadline is accepted; the first after it is refused.
        let revision = saved.revision;
        const stop = Date.now() + waitMs;
        let code: string | undefined;
        while (Date.now() < stop) {
          revision += 1;
          const reply = await bea.createOrders({
            factionId: "north",
            gameId: table.gameId,
            orders: [...saved.orders],
            revision,
            turnNumber: 1
          });
          if (reply.status === 200) {
            expectShape(reply, ordersReply);
            continue;
          }
          code = codeOf(reply);
          break;
        }
        expect(["deadline-passed", "wrong-turn"], "the first refusal after the deadline").toContain(code);
        refused = code === "deadline-passed";
        if (refused) {
          // Still turn 1, and still bea's saved copy: refused orders changed nothing.
          const during = await turnOf(bea, table.gameId, "north", 1).catch(() => undefined);
          if (during !== undefined) expect(during.orders?.orders).toEqual(saved.orders);
          // The sweep may resolve the turn between any two of these calls; after it the refusal is
          // "wrong-turn". Either way nothing late is taken.
          const late = (reply: Reply) => {
            expect(["deadline-passed", "wrong-turn"], "a late action").toContain(codeOf(reply));
          };
          late(await bea.stopSeat({ factionId: "north", gameId: table.gameId, revision: revision - 1, turnNumber: 1 }));
          late(
            await bea.createOrders({
              factionId: "north",
              gameId: table.gameId,
              orders: [],
              revision: revision + 5,
              turnNumber: 1
            })
          );
          // Drafts and marks are refused after the deadline as orders are.
          late(
            await bea.createDraft({
              factionId: "north",
              gameId: table.gameId,
              body: {
                clauses: [{ members: ["republic", "north"], type: "non-aggression" }],
                lifetime: 2,
                parties: ["republic", "north"]
              },
              turnNumber: 1
            })
          );
          late(
            await bea.markDraft({
              draftId: "republic-1",
              factionId: "north",
              gameId: table.gameId,
              mark: "signed",
              revision: 1,
              turnNumber: 1
            })
          );
        }
        const next = await untilTurn(ana, table.gameId, 2, { timeoutMs: waitMs });
        expect(next.turnNumber).toBe(2);
        expect(next.status).toBe("PLAYING");
        // Both seats' orders were played: ana's sent ones and bea's saved ones stood.
        const report = (await turnOf(bea, table.gameId, "north", 2)).report;
        expect(report?.turnNumber).toBe(1);
        const played = (report?.submittedOrders ?? []).map((order) => JSON.stringify(order));
        for (const order of [...sent.orders, ...saved.orders])
          expect(played, `an order that stood: ${JSON.stringify(order)}`).toContain(JSON.stringify(order));
        // The next turn opens for both, with a new deadline.
        const again = await untilGame(
          ana,
          table.gameId,
          "turn 2's deadline",
          (view) => view.turnNumber === 2 && view.deadline !== undefined
        );
        expect(again.seats.filter((seat) => seat.planning).map((seat) => seat.factionId)).toEqual([
          "republic",
          "north"
        ]);
        // The seat that missed the deadline is not locked out of the new turn.
        const reopened = await bea.createOrders({
          factionId: "north",
          gameId: table.gameId,
          orders: [],
          revision: 1,
          turnNumber: 2
        });
        expectShape(reopened, ordersReply);
      }
      expect(
        refused,
        "never saw deadline-passed in six games: the sweep resolves the turn before a call can land"
      ).toBe(true);
    },
    waitMs * 6 + 60_000
  );

  it(
    "resolves a turn nobody sends at all, when the deadline comes",
    async () => {
      const { ana, table } = await timedGame("deadline-silent");
      const next = await untilTurn(ana, table.gameId, 2, { timeoutMs: waitMs });
      expect(next).toMatchObject({ status: "PLAYING", turnNumber: 2 });
    },
    waitMs + 60_000
  );
});
