import { expect } from "vitest";
import { codeOf, expectShape, type Player, type Reply } from "./driver";
import { findOrders, type FindOptions } from "./orders";
import { codes } from "./codes";
import { gameReply, gamesReply, currentTurnReply, refusalSchema, type Game } from "./schemas";

/** A person and the faction they hold. */
export interface Seat {
  readonly factionId: string;
  readonly player: Player;
}

export interface Table {
  readonly gameId: string;
  readonly host: Player;
  readonly inviteCode: string;
  readonly scenarioId: string;
  /** The humans, host first. */
  readonly seats: readonly Seat[];
}

export const spain = "spanish-civil-war-1936";
export const europe = "third-coalition-1805";
/** First faction (the host's default), then the others in the order the scenario lists them. */
export const spainSeats = ["republic", "north", "south"] as const;
export const europeSeats = ["france", "united-kingdom", "prussia", "russia", "austria"] as const;

/**
 * A lobby: the host creates the game on their faction, the others join by invite code. Nothing is
 * started. A lobby can be deleted; a started game is left to expire (90 days), so suites that
 * start games say so on the dev stage by their names.
 */
export async function openLobby(
  host: Player,
  scenarioId: string,
  others: readonly Seat[],
  hostFaction: string,
  timerMinutes = 0,
  seed?: string
): Promise<Table> {
  const made = expectShape(
    await host.createGame({ factionId: hostFaction, scenarioId, timerMinutes }, seed),
    gameReply
  ).game;
  const inviteCode = made.inviteCode;
  if (inviteCode === undefined) throw new Error("The host was not shown the invite code.");
  for (const seat of others)
    expectShape(
      await seat.player.associateSeat({ factionId: seat.factionId, gameId: made.gameId, inviteCode }),
      gameReply
    );
  return {
    gameId: made.gameId,
    host,
    inviteCode,
    scenarioId,
    seats: [{ factionId: hostFaction, player: host }, ...others]
  };
}

/** Every guest of a lobby presses Ready (the host's Start is the host's own). */
export async function readyGuests(table: Pick<Table, "gameId" | "seats">): Promise<void> {
  for (const seat of table.seats.slice(1))
    expectShape(await seat.player.readySeat({ gameId: table.gameId, ready: true }), gameReply);
}

/** `openLobby`, then every guest's Ready, then StartGame. */
export async function startTable(
  host: Player,
  scenarioId: string,
  others: readonly Seat[],
  hostFaction: string,
  timerMinutes = 0,
  seed?: string
): Promise<Table> {
  const table = await openLobby(host, scenarioId, others, hostFaction, timerMinutes, seed);
  await readyGuests(table);
  expectShape(await host.startGame({ gameId: table.gameId }), gameReply);
  return table;
}

export async function getGame(viewer: Player, gameId: string): Promise<Game> {
  return expectShape(await viewer.getGame({ gameId }), gameReply).game;
}

export interface Waiting {
  /** Give up after this long. Without it the wait ends only with the test's own timeout: a slow machine is not a failure. */
  readonly timeoutMs?: number;
}

/**
 * Waits for the game to satisfy `done`, by asking GetGame with the version already seen (the
 * server answers "unchanged" cheaply). Never sleeps for a fixed time: it pauses 80 ms between
 * unchanged answers, which is polling, and ends the moment the state is right.
 */
export async function untilGame(
  viewer: Player,
  gameId: string,
  what: string,
  done: (game: Game) => boolean,
  { timeoutMs }: Waiting = {}
): Promise<Game> {
  const stop = timeoutMs === undefined ? Infinity : Date.now() + timeoutMs;
  let known: number | undefined;
  let last: Game | undefined;
  for (;;) {
    const reply = await viewer.getGame({ gameId, ...(known === undefined ? {} : { knownVersion: known }) });
    if (reply.status !== 200)
      throw new Error(
        `Waiting for ${what}: GetGame answered HTTP ${String(reply.status)} ${JSON.stringify(reply.body)}`
      );
    const body = reply.body as { unchanged?: true };
    if (body.unchanged !== true) {
      last = expectShape(reply, gameReply).game;
      known = last.version;
      if (done(last)) return last;
    }
    if (Date.now() > stop)
      throw new Error(
        `Waited ${String(timeoutMs)} ms for ${what}. Last seen: ${last === undefined ? "nothing" : `turn ${String(last.turnNumber)}, ${last.status}, version ${String(last.version)}`}`
      );
    await new Promise((resolve) => setTimeout(resolve, 80));
  }
}

/** Waits until the game is on turn `n` or later (or over). */
export const untilTurn = (viewer: Player, gameId: string, n: number, waiting?: Waiting): Promise<Game> =>
  untilGame(viewer, gameId, `turn ${String(n)}`, (game) => game.turnNumber >= n || game.status === "ENDED", waiting);

/** A call that may answer `busy` (a retryable code: three lost save races in a row) is tried again. */
export async function unlessBusy(call: () => Promise<Reply>): Promise<Reply> {
  for (let attempt = 0; ; attempt += 1) {
    const reply = await call();
    if (codeOf(reply) !== "busy" || attempt >= 5) return reply;
    await new Promise((resolve) => setTimeout(resolve, 100 * (attempt + 1)));
  }
}

export interface Played {
  readonly attacks: number;
  readonly factionId: string;
  readonly moves: number;
  readonly trials: number;
}

export interface PlayOptions extends FindOptions {
  /** Seats that send an empty turn (default none). */
  readonly empty?: readonly string[];
  /** The game may end on a victory in this turn (it does, in time: a passive person loses by turn 30). */
  readonly mayEnd?: boolean;
  /** Do not wait for the next turn (a caller that must see the state in between). */
  readonly noWait?: boolean;
}

/**
 * One whole turn for these seats: each opens its seat, finds real orders through the server's own
 * validation, saves them, and ends its turn; then waits for the game to reach the next turn. The
 * seats go one after another (a person's saves can race another's; the concurrency suite does
 * that on purpose), the last End Turn resolves the turn.
 */
export async function playTurn(
  table: Table,
  seats: readonly Seat[],
  turnNumber: number,
  options: PlayOptions = {}
): Promise<Played[]> {
  const played: Played[] = [];
  for (const { factionId, player } of seats) {
    expectShape(await unlessBusy(() => player.startSeat({ factionId, gameId: table.gameId, turnNumber })), gameReply);
    const found =
      options.empty?.includes(factionId) === true
        ? { attacks: 0, orders: [], revision: 0, trials: { accepted: 0, refused: 0 } }
        : await findOrders(player, table.gameId, factionId, turnNumber, table.scenarioId, options);
    const stopped = expectShape(
      await unlessBusy(() =>
        player.stopSeat({ factionId, gameId: table.gameId, revision: found.revision, turnNumber })
      ),
      gameReply
    ).game;
    // Unless that End Turn was the last and resolved the turn (the new turn is then being planned).
    if (stopped.turnNumber === turnNumber)
      expect(
        stopped.seats.find((seat) => seat.factionId === factionId)?.planning,
        `${factionId} still planning after End Turn`
      ).toBe(false);
    played.push({
      attacks: found.attacks,
      factionId,
      moves: found.orders.filter((order) => order.kind === "move").length,
      trials: found.trials.accepted + found.trials.refused
    });
  }
  if (options.noWait !== true) {
    const after = await untilTurn(table.host, table.gameId, turnNumber + 1);
    if (after.status === "ENDED" && options.mayEnd !== true) {
      const last = await table.host.getTurn({ gameId: table.gameId, turnNumber: after.turnNumber });
      throw new Error(
        `The game ended on a victory after turn ${String(turnNumber)}. Last report: ${JSON.stringify((last.body as { turn?: { report?: { victory?: unknown; progress?: unknown } } }).turn?.report).slice(0, 700)}`
      );
    }
  }
  return played;
}

/** The turn being planned, as this seat sees it. */
export async function turnOf(player: Player, gameId: string, factionId: string, turnNumber: number) {
  return expectShape(await player.getTurn({ factionId, gameId, turnNumber }), currentTurnReply).turn;
}

/** Every game this person can see, across pages. */
export async function allGames(player: Player): Promise<Game[]> {
  const found: Game[] = [];
  let nextToken: string | undefined;
  do {
    const page = expectShape(await player.listGames(nextToken === undefined ? {} : { nextToken }), gamesReply);
    found.push(...page.games);
    nextToken = page.nextToken;
  } while (nextToken !== undefined);
  return found;
}

/** Removes a lobby; any other game is left to expire. Never fails a test (a game already gone is fine). */
export async function tidy(table: Table): Promise<void> {
  await table.host.deleteGame({ gameId: table.gameId });
}

/** Asserts a refusal: its code, its HTTP status (the table's, or the one given), and the refusal body's shape. */
export function expectRefusal(reply: Reply, code: string, status?: number): void {
  const listed = codes[code]?.status;
  const expected = status ?? (typeof listed === "number" ? listed : undefined);
  expect(
    codeOf(reply),
    `${reply.action} -> HTTP ${String(reply.status)} ${JSON.stringify(reply.body).slice(0, 300)}`
  ).toBe(code);
  if (expected !== undefined) expect(reply.status, `${reply.action} refused "${code}"`).toBe(expected);
  expectShape(reply, refusalSchema, reply.status);
}

/** A game where the host is the only person: every other seat is a computer, so End Turn resolves the turn at once. */
export const soloGame = (host: Player, scenarioId = spain, hostFaction = "republic", seed?: string): Promise<Table> =>
  startTable(host, scenarioId, [], hostFaction, 0, seed);
