import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "../../../main/app";
import type { FactionId } from "../../../main/engine/types";
import type { OnlineGame, OnlineRefusal, OnlineResult } from "../../../main/game/client";
import type { GameId } from "../../../main/game/types";
import { RegistryContext } from "../../../main/hooks";
import { viewReceived } from "../../../main/state/gameSlice";
import type { Remote } from "../../../main/remote";
import type { AuthState } from "../../../main/remote/auth";
import { OnlineProvider } from "../../../main/screens/online/OnlineProvider";
import { gameStatus } from "../../../main/screens/online/GamesList";
import { cleanCode, takeGameId, inviteLink, joinCodeFromAddress, keepJoinCode, takeJoinCode, looksLikeCode } from "../../../main/screens/online/joinLink";
import { timeLeftText, timerWords } from "../../../main/screens/online/time";
import { turnTimeWords } from "../../../main/screens/online/timeWords";
import { spainId, testRegistry, testStore } from "../../support";
import { Attach, plannedStore } from "./support";
import "../../../main/remote/words";

afterEach(() => { cleanup(); vi.restoreAllMocks(); window.sessionStorage.clear(); });

const ok = <T,>(value: T): OnlineResult<T> => ({ ok: true, value });
const no = (code: OnlineRefusal["code"], reason?: OnlineRefusal["reason"]): OnlineResult<never> => ({ ok: false, refusal: { code, ...(reason === undefined ? {} : { reason }) } });
const id = (text: string): GameId => text as GameId;
const f = (text: string): FactionId => text as FactionId;

function game(over: Partial<OnlineGame> = {}): OnlineGame {
  return {
    gameId: id("g1"), host: true, inviteCode: "ABCD2345", scenarioId: spainId, status: "LOBBY", timerMinutes: 0, turnNumber: 1, version: 1,
    seats: [
      { factionId: f("republic"), holder: "PERSON", mine: true, planning: true },
      { factionId: f("north"), holder: "OPEN", mine: false, planning: false },
      { factionId: f("south"), holder: "OPEN", mine: false, planning: false }
    ],
    ...over
  };
}

interface Setup {
  readonly auth?: AuthState;
  readonly dev?: boolean;
  readonly online?: Partial<Remote["client"]["online"]>;
}

function setup({ auth = { kind: "signed-in", name: "ana" }, dev = true, online = {} }: Setup = {}) {
  let state: AuthState = auth;
  const listeners = new Set<(s: AuthState) => void>();
  const games = new Set<(g: OnlineGame) => void>();
  const events = new Set<(e: unknown) => void>();
  const unsaved = new Set<(u: boolean) => void>();
  const api = {
    hasUnsaved: vi.fn(() => false),
    subscribeUnsaved: vi.fn((l: (u: boolean) => void) => { unsaved.add(l); return () => { unsaved.delete(l); }; }),
    answerSeatRequest: vi.fn(() => Promise.resolve(ok(game()))),
    close: vi.fn(),
    create: vi.fn(() => Promise.resolve(ok(game()))),
    deleteGame: vi.fn(() => Promise.resolve(ok(id("g1")))),
    find: vi.fn(() => Promise.resolve(ok(game({ host: false })))),
    leaveSeat: vi.fn(() => Promise.resolve(ok(game()))),
    list: vi.fn(() => Promise.resolve(ok([] as readonly OnlineGame[]))),
    open: vi.fn(() => Promise.resolve(ok(game()))),
    requestSeat: vi.fn(() => Promise.resolve(ok(game()))),
    start: vi.fn(() => Promise.resolve(ok(game()))),
    subscribeGame: vi.fn((listener: (g: OnlineGame) => void) => { games.add(listener); return () => { games.delete(listener); }; }),
    takeSeat: vi.fn(() => Promise.resolve(ok(game()))),
    ...online
  };
  const signIn = vi.fn((name?: string) => { state = { kind: "signed-in", name: name ?? "g" }; listeners.forEach((l) => { l(state); }); return Promise.resolve(); });
  const signOut = vi.fn();
  const remote = {
    auth: { complete: vi.fn(), expire: vi.fn(), header: vi.fn(), restore: vi.fn(), signIn, signOut, state: () => state, subscribe: (l: (s: AuthState) => void) => { listeners.add(l); return () => { listeners.delete(l); }; } },
    client: { dispose: vi.fn(), online: api, send: vi.fn(), subscribe: vi.fn((l: (e: unknown) => void) => { events.add(l); return () => { events.delete(l); }; }) },
    config: { apiUrl: "http://x", ...(dev ? {} : { authClientId: "c", authDomain: "d" }) }
  } as unknown as Remote;
  const switchClient = vi.fn();
  const push = (g: OnlineGame): void => { act(() => { games.forEach((l) => { l(g); }); }); };
  const setUnsaved = (u: boolean): void => { act(() => { unsaved.forEach((l) => { l(u); }); }); };
  const emit = (e: unknown): void => { act(() => { events.forEach((l) => { l(e); }); }); };
  return { api, emit, push, remote, setUnsaved, signIn, signOut, switchClient };
}

function show(s: ReturnType<typeof setup>, path = "/online", store = testStore(), attached?: OnlineGame) {
  const user = userEvent.setup();
  render(
    <Provider store={store}>
      <RegistryContext value={testRegistry()}>
        <OnlineProvider configured load={() => Promise.resolve(s.remote)} switchClient={s.switchClient}>
          {attached === undefined ? null : <Attach game={attached} remote={s.remote} />}
          <MemoryRouter initialEntries={[path]}><App /></MemoryRouter>
        </OnlineProvider>
      </RegistryContext>
    </Provider>
  );
  return { store, user };
}

describe("start screen", () => {
  it("offers Play online only when online play is there", async () => {
    const s = setup();
    show(s, "/");
    expect(await screen.findByRole("button", { name: "Play online" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Create game" })).toBeInTheDocument();
  });
  it("offers the way back to a game left behind, asking for sign-in when signed out", async () => {
    window.localStorage.setItem("spanish-diplomacy.lastgame", "g1");
    const s = setup({ auth: { kind: "signed-out" } });
    const { user } = show(s, "/");
    expect(await screen.findByText(/Sign in to go back to it/u)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Sign in to continue" }));
    expect(await screen.findByRole("heading", { name: "Sign in" })).toBeInTheDocument();
    window.localStorage.removeItem("spanish-diplomacy.lastgame");
  });
  it("shows nothing online without it", async () => {
    render(<Provider store={testStore()}><RegistryContext value={testRegistry()}><OnlineProvider configured load={() => Promise.resolve(undefined)} switchClient={vi.fn()}><MemoryRouter><App /></MemoryRouter></OnlineProvider></RegistryContext></Provider>);
    expect(await screen.findByRole("button", { name: "Create game" })).toBeInTheDocument();
    await waitFor(() => { expect(screen.queryByRole("button", { name: "Play online" })).toBeNull(); });
  });
  it("shows nothing online when not configured", () => {
    render(<Provider store={testStore()}><RegistryContext value={testRegistry()}><MemoryRouter><App /></MemoryRouter></RegistryContext></Provider>);
    expect(screen.queryByRole("button", { name: "Play online" })).toBeNull();
  });
  it("goes to the games", async () => {
    const s = setup();
    const { user } = show(s, "/");
    await user.click(await screen.findByRole("button", { name: "Play online" }));
    expect(await screen.findByRole("heading", { name: "Your games" })).toBeInTheDocument();
  });
});

describe("sign in", () => {
  it("asks for a name with the local API and signs in", async () => {
    const s = setup({ auth: { kind: "signed-out" } });
    const { user } = show(s);
    await user.type(await screen.findByLabelText(/Your name/u), "bob");
    await user.click(screen.getByRole("button", { name: "Sign in" }));
    expect(s.signIn).toHaveBeenCalledWith("bob");
    expect(await screen.findByRole("heading", { name: "Your games" })).toBeInTheDocument();
  });
  it("has Google's button otherwise, and keeps the code across the page", async () => {
    const s = setup({ auth: { kind: "signed-out" }, dev: false });
    const { user } = show(s, "/online/join/ABCD2345");
    expect(await screen.findByText(/code ABCD2345/u)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Sign in with Google" }));
    expect(s.signIn).toHaveBeenCalled();
    expect(window.sessionStorage.length).toBe(1);
  });
  it("says kindly when the account is not on the list", async () => {
    const s = setup({ auth: { kind: "signed-out" }, dev: false });
    const { SignIn } = await import("../../../main/screens/online/SignIn");
    render(<MemoryRouter><SignIn auth={s.remote.auth} dev={false} search="?error=access_denied" /></MemoryRouter>);
    expect(screen.getByRole("alert")).toHaveTextContent("not on the list");
  });
  it("goes back", async () => {
    const s = setup({ auth: { kind: "signed-out" } });
    const { user } = show(s);
    await user.click(await screen.findByRole("button", { name: "Back" }));
    expect(await screen.findByRole("button", { name: "Create game" })).toBeInTheDocument();
  });
});

describe("your games", () => {
  it("says so in one line when empty, and offers New game and Join", async () => {
    const s = setup();
    show(s);
    expect(await screen.findByText("You have no games yet.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "New game" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Join with a code" })).toBeInTheDocument();
  });
  it("lists games, the one waiting on you first", async () => {
    const waiting = game({ gameId: id("g2"), host: false, status: "PLAYING", turnNumber: 4, deadline: Date.now() + 3 * 3_600_000 });
    const lobby = game({ gameId: id("g1") });
    const paused = game({ gameId: id("g3"), status: "STOPPED" });
    const s = setup({ online: { list: vi.fn(() => Promise.resolve(ok([paused, lobby, waiting]))) } });
    const { user } = show(s);
    const rows = await screen.findAllByRole("button", { name: /Spain/u });
    expect(rows[0]).toHaveTextContent("Waiting on you");
    expect(rows[0]).toHaveTextContent("left");
    expect(rows[0]).toHaveTextContent("Turn 4");
    expect(rows[1]).toHaveTextContent("Not started");
    expect(rows[2]).toHaveTextContent("Paused");
    await user.click(rows[1]!);
    expect(await screen.findByRole("heading", { name: "Spain, July 1936" })).toBeInTheDocument();
  });
  it("says what is happening and what failed, in words", async () => {
    let first = true;
    const list = vi.fn(() => { if (first) { first = false; return Promise.resolve(no("network")); } return Promise.resolve(ok([])); });
    const s = setup({ online: { list } });
    const { user } = show(s);
    expect(await screen.findByRole("alert")).toHaveTextContent("could not be reached");
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("You have no games yet.")).toBeInTheDocument();
  });
  it("shows the loading words first, and signs out", async () => {
    const s = setup({ online: { list: vi.fn(() => new Promise<never>(() => undefined)) } });
    const { user } = show(s);
    expect(await screen.findByText(/Looking for your games/u)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Sign out" }));
    expect(s.signOut).toHaveBeenCalled();
  });
  it("words every row status", () => {
    const now = 1000;
    expect(gameStatus(game({ status: "ENDED" }), now).key).toBe("ended");
    expect(gameStatus(game({ status: "PLAYING", seats: [{ factionId: f("a"), holder: "PERSON", mine: true, planning: false }] }), now).key).toBe("sent");
    expect(gameStatus(game({ status: "PLAYING", seats: [] }), now).key).toBe("others");
  });
});

describe("new game", () => {
  it("creates a game with the chosen timer and goes to its lobby", async () => {
    const s = setup();
    const { user } = show(s, "/online/new");
    await user.click(await screen.findByLabelText("24 hours"));
    await user.click(screen.getByRole("button", { name: "Create game" }));
    expect(s.api.create).toHaveBeenCalledWith(expect.objectContaining({ timerMinutes: 1440 }));
    expect(await screen.findByRole("heading", { name: "Sides" })).toBeInTheDocument();
  });
  it("says why a game could not be made", async () => {
    const s = setup({ online: { create: vi.fn(() => Promise.resolve(no("busy"))) } });
    const { user } = show(s, "/online/new");
    await user.click(await screen.findByRole("button", { name: "Create game" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("busy");
    await user.selectOptions(screen.getByLabelText("Your side"), "north");
    await user.click(screen.getByRole("button", { name: "Back" }));
    expect(await screen.findByRole("heading", { name: "Your games" })).toBeInTheDocument();
  });
});

describe("lobby", () => {
  it("shows the host the code, the sides and Start", async () => {
    const s = setup();
    Object.defineProperty(navigator, "share", { configurable: true, value: undefined });
    const { user } = show(s, "/online/game/g1");
    expect(await screen.findByText("ABCD2345")).toBeInTheDocument();
    expect(s.switchClient).toHaveBeenCalledWith(s.remote.client);
    await user.click(screen.getByRole("button", { name: "Copy code" }));
    expect(await screen.findByText("Code copied")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Copy link" }));
    expect(await navigator.clipboard.readText()).toContain("?join=ABCD2345");
    await user.click(screen.getByRole("button", { name: "Leave Republican Government" }));
    expect(s.api.leaveSeat).toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Start game" }));
    expect(s.api.start).toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Delete game" }));
    await user.click(screen.getByRole("button", { name: "Keep it" }));
    await user.click(screen.getByRole("button", { name: "Delete game" }));
    await user.click(screen.getAllByRole("button", { name: "Delete game" })[0]!);
    expect(s.api.deleteGame).toHaveBeenCalled();
  });
  it("uses the share sheet where there is one", async () => {
    const share = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, "share", { configurable: true, value: share });
    const s = setup();
    const { user } = show(s, "/online/game/g1");
    await user.click(await screen.findByRole("button", { name: "Share invite" }));
    expect(share).toHaveBeenCalledWith(expect.objectContaining({ url: expect.stringContaining("join=ABCD2345") }));
  });
  it("shows a guest the seats and the wait, and takes a side", async () => {
    const guest = game({ host: false, seats: [
      { factionId: f("republic"), holder: "PERSON", mine: false, planning: true },
      { factionId: f("north"), holder: "OPEN", mine: false, planning: false },
      { factionId: f("south"), holder: "COMPUTER", mine: false, planning: false }
    ] });
    const s = setup({ online: { open: vi.fn(() => Promise.resolve(ok(guest))) } });
    const { user } = show(s, "/online/game/g1");
    expect(await screen.findByText("Waiting for the host to start the game.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Start game" })).toBeNull();
    expect(screen.getByText("Another player")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /^Take Northern/u }));
    expect(s.api.takeSeat).toHaveBeenCalled();
  });
  it("says the seat is taken, in place", async () => {
    const guest = game({ host: false, seats: [{ factionId: f("north"), holder: "OPEN", mine: false, planning: false }] });
    const s = setup({ online: { open: vi.fn(() => Promise.resolve(ok(guest))), takeSeat: vi.fn(() => Promise.resolve(no("seat-taken"))) } });
    const { user } = show(s, "/online/game/g1");
    await user.click(await screen.findByRole("button", { name: /^Take Northern/u }));
    expect(await screen.findByRole("alert")).toHaveTextContent("already taken");
  });
  it("follows the lobby as it changes", async () => {
    const s = setup();
    show(s, "/online/game/g1");
    await screen.findByText("ABCD2345");
    s.push(game({ seats: [{ factionId: f("republic"), holder: "PERSON", mine: true, planning: true }, { factionId: f("north"), holder: "PERSON", mine: false, planning: true }] }));
    expect(await screen.findByText("Another player")).toBeInTheDocument();
  });
  it("tells why it could not be opened, and tries again", async () => {
    let first = true;
    const open = vi.fn(() => { if (first) { first = false; return Promise.resolve(no("unknown-game")); } return Promise.resolve(ok(game())); });
    const s = setup({ online: { open } });
    const { user } = show(s, "/online/game/g1");
    expect(await screen.findByRole("alert")).toHaveTextContent("could not be found");
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("ABCD2345")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Back" }));
    expect(s.api.close).toHaveBeenCalled();
  });
  it("opens a game under way", async () => {
    const playing = game({ status: "PLAYING" });
    const s = setup({ online: { open: vi.fn(() => Promise.resolve(ok(playing))) } });
    show(s, "/online/game/g1");
    expect(await screen.findByText(/Opening the game/u)).toBeInTheDocument();
  });
});

describe("join", () => {
  it("finds a game by its code and takes a side", async () => {
    const open = game({ host: false, seats: [{ factionId: f("republic"), holder: "PERSON", mine: false, planning: true }, { factionId: f("north"), holder: "OPEN", mine: false, planning: false }] });
    const s = setup({ online: { find: vi.fn(() => Promise.resolve(ok(open))) } });
    const { user } = show(s, "/online/join");
    await user.type(await screen.findByLabelText(/Invite code/u), "abcd-2345");
    await user.click(screen.getByRole("button", { name: "Find game" }));
    await user.click((await screen.findAllByRole("button", { name: /^Take / }))[0]!);
    expect(s.api.takeSeat).toHaveBeenCalledWith(id("g1"), expect.anything(), "ABCD2345");
    expect(await screen.findByRole("heading", { name: "Sides" })).toBeInTheDocument();
  });
  it("tells a taken side under its own button, takes the player there, and looks again", async () => {
    const open = game({ host: false, seats: [{ factionId: f("republic"), holder: "OPEN", mine: false, planning: false }, { factionId: f("north"), holder: "OPEN", mine: false, planning: false }] });
    const find = vi.fn(() => Promise.resolve(ok(open)));
    const s = setup({ online: { find, takeSeat: vi.fn(() => Promise.resolve(no("seat-taken"))) } });
    const { user } = show(s, "/online/join/ABCD2345");
    const buttons = await screen.findAllByRole("button", { name: /^Take / });
    await user.click(buttons[1]!);
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("That seat is already taken.");
    expect(buttons[1]!.closest("li")).toContainElement(alert);
    expect(alert).toHaveFocus();
    expect(find.mock.calls.length).toBeGreaterThan(1);
  });
  it("looks up a code from a link at once", async () => {
    const s = setup();
    show(s, "/online/join/ABCD2345");
    expect(await screen.findByRole("heading", { name: /Spain, July 1936/u })).toBeInTheDocument();
    expect(s.api.find).toHaveBeenCalledWith({ inviteCode: "ABCD2345" });
  });
  it("says a short code is not one, and that an unknown game is not found", async () => {
    const s = setup({ online: { find: vi.fn(() => Promise.resolve(no("unknown-game"))) } });
    const { user } = show(s, "/online/join");
    await user.type(await screen.findByLabelText(/Invite code/u), "AB");
    await user.click(screen.getByRole("button", { name: "Find game" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("8 letters");
    await user.clear(screen.getByLabelText(/Invite code/u));
    await user.type(screen.getByLabelText(/Invite code/u), "ZZZZ2222");
    await user.click(screen.getByRole("button", { name: "Find game" }));
    expect(await screen.findByText(/could not be found/u)).toBeInTheDocument();
  });
  it("asks to take over a computer's side of a game under way", async () => {
    const started = game({ host: false, status: "PLAYING", seats: [
      { factionId: f("republic"), holder: "PERSON", mine: false, planning: true },
      { factionId: f("north"), holder: "COMPUTER", mine: false, planning: false },
      { factionId: f("south"), holder: "COMPUTER", mine: false, planning: false }
    ] });
    const s = setup({ online: { find: vi.fn(() => Promise.resolve(ok(started))) } });
    const { user } = show(s, "/online/join/ABCD2345");
    await user.click((await screen.findAllByRole("button", { name: /^Ask to take over/ }))[0]!);
    expect(s.api.requestSeat).toHaveBeenCalled();
    expect(await screen.findByText(/Request sent/u)).toBeInTheDocument();
  });
  it("tells a player whose request was allowed which side they have, and offers Start playing", async () => {
    const taken = game({ host: false, status: "PLAYING", seats: [
      { factionId: f("republic"), holder: "PERSON", mine: false, planning: true },
      { factionId: f("north"), holder: "PERSON", mine: true, planning: true },
      { factionId: f("south"), holder: "COMPUTER", mine: false, planning: false }
    ] });
    const s = setup({ online: { find: vi.fn(() => Promise.resolve(ok(taken))) } });
    show(s, "/online/join/ABCD2345");
    expect(await screen.findByText(/You have Northern Insurgent Command\. Start playing\./u)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Start playing" })).toBeInTheDocument();
  });
  it("opens a game the player is already in", async () => {
    const s = setup({ online: { find: vi.fn(() => Promise.resolve(ok(game()))) } });
    const { user } = show(s, "/online/join/ABCD2345");
    await user.click(await screen.findByRole("button", { name: "Open the game" }));
    expect(await screen.findByRole("heading", { name: "Sides" })).toBeInTheDocument();
  });
});

describe("a game under way", () => {
  const playing = (over: Partial<OnlineGame> = {}): OnlineGame => game({
    status: "PLAYING", deadline: Date.now() + 90_000,
    seats: [
      { factionId: f("republic"), holder: "PERSON", mine: true, planning: false },
      { factionId: f("north"), holder: "PERSON", mine: false, planning: true, requested: false },
      { factionId: f("south"), holder: "COMPUTER", mine: false, planning: false, requested: true }
    ],
    ...over
  });
  async function inGame(game0: OnlineGame = playing()) {
    const s = setup();
    const shown = show(s, "/orders", plannedStore(), game0);
    await screen.findByRole("banner");
    return { ...shown, s };
  }
  it("is covered by the paused words, with Resume for the host", async () => {
    const { s, user } = await inGame();
    s.push(playing({ status: "STOPPED", reason: "idle" }));
    const cover = await screen.findByRole("dialog", { name: "Game paused" });
    expect(cover).toHaveTextContent("Paused: nobody played for three turns.");
    expect(cover).toHaveTextContent("You can resume it.");
    await user.click(within(cover).getByRole("button", { name: "Resume game" }));
    expect(s.api.start).toHaveBeenCalled();
  });
  it("words each reason, and a guest cannot resume", async () => {
    const { s, user } = await inGame();
    s.push(playing({ host: false, reason: "host", status: "STOPPED" }));
    expect(await screen.findByText(/the host stopped the game/u)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Resume game" })).toBeNull();
    expect(screen.getByText(/The host can resume it/u)).toBeInTheDocument();
    s.push(playing({ reason: "needs-version", status: "STOPPED", version: 3 }));
    expect(await screen.findByText(/newer version of the rules/u)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Resume game" })).toBeNull();
    s.push(playing({ status: "STOPPED", version: 4 }));
    expect(await screen.findByText(/Paused\. You can resume/u)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Your games" }));
    expect(await screen.findByRole("heading", { name: "Your games" })).toBeInTheDocument();
  });
  it("shows who is still planning, and the host's request with Allow and Decline", async () => {
    const { s, user } = await inGame();
    s.push(playing());
    const chip = await screen.findByRole("button", { name: /Request/u });
    expect(chip).toBeInTheDocument();
    await user.click(chip);
    const sheet = await screen.findByRole("dialog", { name: "Orders sent" });
    // Your own side says "You", the other person is "Player 2" (the server holds no names).
    expect(within(sheet).getByText("You: Orders sent")).toBeInTheDocument();
    expect(within(sheet).getByText("Player 2: Still planning")).toBeInTheDocument();
    expect(within(sheet).getByText(/Turn ends in 1:/u)).toBeInTheDocument();
    await user.click(within(sheet).getByRole("button", { name: "Allow" }));
    expect(s.api.answerSeatRequest).toHaveBeenCalledWith(id("g1"), "south", true);
    await user.click(within(sheet).getByRole("button", { name: "Decline" }));
    expect(s.api.answerSeatRequest).toHaveBeenLastCalledWith(id("g1"), "south", false);
    await user.click(within(sheet).getByRole("button", { name: "Close" }));
  });
  it("says quietly when orders are not saved yet", async () => {
    const { s } = await inGame();
    s.setUnsaved(true);
    expect(await screen.findByText("Not saved yet. Trying again.")).toBeInTheDocument();
    s.setUnsaved(false);
    await waitFor(() => { expect(screen.queryByText("Not saved yet. Trying again.")).toBeNull(); });
    // Then "Saved." for a moment, and nothing.
    expect(screen.getByText("Saved.")).toBeInTheDocument();
    await waitFor(() => { expect(screen.queryByText("Saved.")).toBeNull(); }, { timeout: 4000 });
  });
  it("says plainly when the orders were changed on another device", async () => {
    const { s, user } = await inGame();
    s.emit({ kind: "refused", refusal: { code: "orders-changed", online: true } });
    expect(await screen.findByRole("alert")).toHaveTextContent(/another device|changed/u);
    await user.click(screen.getByRole("button", { name: "I have read them" }));
    await waitFor(() => { expect(screen.queryByRole("button", { name: "I have read them" })).toBeNull(); });
  });
  it("counts the orders sent, and has Sign out in Menu", async () => {
    const { s, user } = await inGame();
    s.push(playing({ deadline: undefined as never, host: false }));
    expect(await screen.findByRole("button", { name: /1 of 2 sent/u })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Menu" }));
    await user.click(await screen.findByRole("button", { name: "Sign out" }));
    expect(s.signOut).toHaveBeenCalled();
  });
});

describe("a game under way: orders and Menu", () => {
  const live = game({ status: "PLAYING", seats: [
    { factionId: f("republic"), holder: "PERSON", mine: true, planning: true },
    { factionId: f("north"), holder: "COMPUTER", mine: false, planning: false },
    { factionId: f("south"), holder: "COMPUTER", mine: false, planning: false }
  ] });
  it("closes the Orders list once this side's orders are sent, and the map shows", async () => {
    const s = setup();
    const store = plannedStore();
    const { user } = show(s, "/orders", store, live);
    await user.click(await screen.findByRole("button", { name: "End turn" }));
    expect(await screen.findByRole("complementary", { name: "Orders" })).toBeInTheDocument();
    const view = store.getState().game.view ?? (await import("./support")).viewOf();
    act(() => { store.dispatch(viewReceived({ ...view, ready: [f("republic")] })); });
    await waitFor(() => { expect(screen.queryByRole("complementary", { name: "Orders" })).toBeNull(); });
  });
  it("after Send says plainly that orders are sent and who the turn waits for, and offers Change orders", async () => {
    const s = setup();
    const store = plannedStore();
    const two = game({ status: "PLAYING", deadline: Date.now() + 90_000, seats: [
      { factionId: f("republic"), holder: "PERSON", mine: true, planning: false, reopenable: true },
      { factionId: f("north"), holder: "PERSON", mine: false, planning: true },
      { factionId: f("south"), holder: "COMPUTER", mine: false, planning: false }
    ] });
    const { user } = show(s, "/orders", store, two);
    await screen.findByRole("button", { name: "End turn" });
    const { viewOf } = await import("./support");
    act(() => { store.dispatch(viewReceived({ ...viewOf(), ready: [f("republic")], saved: { ended: true, orders: [], revision: 1 } })); });
    expect(await screen.findByText(/Orders sent\. Waiting for 1 other player\./u)).toBeInTheDocument();
    // The bar's button reads as done, and opens the list, which says so and offers Change orders.
    await user.click(screen.getByRole("button", { name: "Orders sent" }));
    expect(await screen.findByRole("complementary", { name: "Orders" })).toHaveTextContent("Change orders");
    expect(screen.queryByRole("button", { name: "Send orders" })).toBeNull();
  });
  it("offers no Change orders once the server will not take the orders back, or time is up", async () => {
    const s = setup();
    const store = plannedStore();
    const stuck = game({ status: "PLAYING", deadline: Date.now() + 90_000, seats: [
      { factionId: f("republic"), holder: "PERSON", mine: true, planning: false },
      { factionId: f("north"), holder: "PERSON", mine: false, planning: true },
      { factionId: f("south"), holder: "COMPUTER", mine: false, planning: false }
    ] });
    show(s, "/orders", store, stuck);
    await screen.findByRole("button", { name: "End turn" });
    const { viewOf } = await import("./support");
    act(() => { store.dispatch(viewReceived({ ...viewOf(), ready: [f("republic")], saved: { ended: true, orders: [], revision: 1 } })); });
    expect(await screen.findByText(/Orders sent\. Waiting for 1 other player\./u)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Change orders" })).toBeNull();
  });
  it("offers the host Pause game when the server would allow it, and sends the pause", async () => {
    const s = setup();
    const store = plannedStore();
    const { viewOf } = await import("./support");
    act(() => { store.dispatch(viewReceived({ ...viewOf(), pausable: true })); });
    const { user } = show(s, "/orders", store, live);
    await user.click(await screen.findByRole("button", { name: "Menu" }));
    await user.click(await screen.findByRole("button", { name: "Pause game" }));
    expect(s.remote.client.send).toHaveBeenCalledWith(expect.objectContaining({ command: expect.objectContaining({ kind: "pause" }), kind: "game" }));
  });
  it("does not offer it otherwise", async () => {
    const s = setup();
    const { user } = show(s, "/orders", plannedStore(), live);
    await user.click(await screen.findByRole("button", { name: "Menu" }));
    await screen.findByRole("button", { name: "Sign out" });
    expect(screen.queryByRole("button", { name: "Pause game" })).toBeNull();
  });
});

describe("a tapped notification", () => {
  it("keeps the game across sign-in, and opens it after", async () => {
    const s = setup({ auth: { kind: "signed-out" }, dev: false });
    const { user } = show(s, "/online/game/g1");
    await user.click(await screen.findByRole("button", { name: "Sign in with Google" }));
    expect(window.sessionStorage.getItem("spanish-diplomacy.game")).toBe("g1");
    cleanup();
    const back = setup();
    show(back, "/");
    expect(await screen.findByText("ABCD2345")).toBeInTheDocument();
    expect(window.sessionStorage.getItem("spanish-diplomacy.game")).toBeNull();
  });
  it("ignores a kept game that is not an id", () => {
    window.sessionStorage.setItem("spanish-diplomacy.game", "not an id!");
    expect(takeGameId()).toBeUndefined();
  });
});

describe("helpers", () => {
  it("clean and check codes, and make the link", () => {
    expect(cleanCode("ab-cd 2345")).toBe("ABCD2345");
    expect(looksLikeCode("ABCD2345")).toBe(true);
    expect(looksLikeCode("AB")).toBe(false);
    expect(inviteLink("ABCD2345", { origin: "https://x.test", pathname: "/assets/" })).toBe("https://x.test/assets/?join=ABCD2345");
  });
  it("keeps a code from the address, and cleans it", () => {
    const store = window.sessionStorage;
    const clean = vi.fn();
    expect(joinCodeFromAddress({ hash: "#/", pathname: "/a/", search: "" }, clean, store)).toBeUndefined();
    expect(joinCodeFromAddress({ hash: "#/", pathname: "/a/", search: "?join=nope" }, clean, store)).toBeUndefined();
    expect(clean).toHaveBeenCalledWith("/a/#/");
    expect(joinCodeFromAddress({ hash: "", pathname: "/a/", search: "?join=abcd2345" }, clean, store)).toBe("ABCD2345");
    expect(takeJoinCode(store)).toBe("ABCD2345");
    expect(takeJoinCode(store)).toBeUndefined();
    keepJoinCode("ZZZZ2222", store);
    expect(takeJoinCode(store)).toBe("ZZZZ2222");
  });
  it("words times", () => {
    expect(timeLeftText(0)).toBe("Time is up");
    expect(timeLeftText(65_000)).toBe("1:05");
    expect(timeLeftText(59_900)).toBe("1:00");
    expect(timeLeftText(3 * 3_600_000 + 20 * 60_000)).toBe("3 h 20 min");
    expect(timeLeftText(3 * 3_600_000 + 20 * 60_000, true)).toBe("3h 20min");
    expect(timeLeftText(2 * 86_400_000 + 5 * 3_600_000)).toBe("2 d 5 h");
    expect(timerWords(0)).toBe("No timer");
    // Turn 1 gets double time on the server, and the lobby says so.
    expect(turnTimeWords(10)).toBe("20 minutes for the first turn, then 10 minutes");
    expect(turnTimeWords(30)).toBe("1 hour for the first turn, then 30 minutes");
    expect(turnTimeWords(1440)).toBe("48 hours for the first turn, then 24 hours");
    expect(turnTimeWords(4320)).toBe("6 days for the first turn, then 3 days");
    expect(turnTimeWords(0)).toBe("No time limit");
    expect(timerWords(4320)).toBe("3 days");
    expect(timerWords(7)).toBe("7 min");
  });
  it("opens the join screen for a link at start", async () => {
    window.history.replaceState(null, "", "/?join=ABCD2345");
    const s = setup();
    show(s, "/");
    expect(await screen.findByRole("heading", { name: /Spain, July 1936/u })).toBeInTheDocument();
    window.history.replaceState(null, "", "/");
  });
});
