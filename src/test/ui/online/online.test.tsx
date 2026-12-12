// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { preloadLazyScreens } from "../../support/lazyScreens";
import { App } from "../../../main/app";
import type { FactionId } from "../../../main/engine/types";
import type { LobbyMessage, OnlineGame, OnlineRefusal, OnlineResult } from "../../../main/game/client";
import type { GameId } from "../../../main/game/types";
import { RegistryContext } from "../../../main/hooks";
import { viewReceived } from "../../../main/state/gameActions";
import type { Remote } from "../../../main/remote";
import type { AuthState } from "../../../main/remote/auth";
import { OnlineProvider } from "../../../main/screens/online/OnlineProvider";
import { gameStatus } from "../../../main/screens/online/GamesList";
import {
  cleanCode,
  takeGameId,
  inviteLink,
  joinCodeFromAddress,
  keepJoinCode,
  takeJoinCode,
  looksLikeCode
} from "../../../main/screens/online/joinLink";
import { timeLeftText, timerWords } from "../../../main/presentation/screens/online/time";
import { turnTimeWords } from "../../../main/presentation/screens/online/timeWords";
import { spainId, testRegistry, testStore } from "../../support/support";
import { Attach, plannedStore } from "./support";
import "../../../main/remote/words";
import { t } from "../../../main/i18n";
import "../../../main/i18n/en/home";
import "../../../main/i18n/en/onlineMore";
import "../../../main/i18n/en/online";
import "../../../main/i18n/en/shell";
import "../../../main/i18n/en/orders";
import "../../../main/i18n/en/remote";
import "../../../main/i18n/en/diplomacyScreen";

// The app's lazy screens, loaded before any test looks for one.
beforeAll(preloadLazyScreens);

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  window.sessionStorage.clear();
});

const ok = <T,>(value: T): OnlineResult<T> => ({ ok: true, value });
const no = (code: OnlineRefusal["code"], reason?: OnlineRefusal["reason"]): OnlineResult<never> => ({
  ok: false,
  refusal: { code, ...(reason === undefined ? {} : { reason }) }
});
const id = (text: string): GameId => text as GameId;
const f = (text: string): FactionId => text as FactionId;

function game(over: Partial<OnlineGame> = {}): OnlineGame {
  return {
    gameId: id("g1"),
    host: true,
    inviteCode: "ABCD2345",
    scenarioId: spainId,
    status: "LOBBY",
    timerMinutes: 0,
    turnNumber: 1,
    version: 1,
    seats: [
      { factionId: f("republic"), holder: "PERSON", mine: true, host: true, planning: true, ready: false },
      { factionId: f("north"), holder: "OPEN", mine: false, host: false, planning: false, ready: false },
      { factionId: f("south"), holder: "OPEN", mine: false, host: false, planning: false, ready: false }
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
    subscribeUnsaved: vi.fn((l: (u: boolean) => void) => {
      unsaved.add(l);
      return () => {
        unsaved.delete(l);
      };
    }),
    answerSeatRequest: vi.fn(() => Promise.resolve(ok(game()))),
    close: vi.fn(),
    create: vi.fn(() => Promise.resolve(ok(game()))),
    deleteGame: vi.fn(() => Promise.resolve(ok(id("g1")))),
    find: vi.fn(() => Promise.resolve(ok(game({ host: false })))),
    leaveSeat: vi.fn(() => Promise.resolve(ok(game()))),
    lobbyChat: vi.fn(() => Promise.resolve(ok([] as readonly LobbyMessage[]))),
    list: vi.fn(() => Promise.resolve(ok([] as readonly OnlineGame[]))),
    open: vi.fn(() => Promise.resolve(ok(game()))),
    profile: vi.fn(() => Promise.resolve(ok({ name: "Ana" }))),
    requestSeat: vi.fn(() => Promise.resolve(ok(game()))),
    sayInLobby: vi.fn(() => Promise.resolve(ok([] as readonly LobbyMessage[]))),
    setName: vi.fn((name: string) => Promise.resolve(ok(name))),
    setReady: vi.fn(() => Promise.resolve(ok(game()))),
    start: vi.fn(() => Promise.resolve(ok(game()))),
    subscribeGame: vi.fn((listener: (g: OnlineGame) => void) => {
      games.add(listener);
      return () => {
        games.delete(listener);
      };
    }),
    takeSeat: vi.fn(() => Promise.resolve(ok(game()))),
    ...online
  };
  const signIn = vi.fn((name?: string) => {
    state = { kind: "signed-in", name: name ?? "g" };
    listeners.forEach((l) => {
      l(state);
    });
    return Promise.resolve();
  });
  const signOut = vi.fn();
  const remote = {
    auth: {
      complete: vi.fn(),
      expire: vi.fn(),
      header: vi.fn(),
      restore: vi.fn(),
      signIn,
      signOut,
      state: () => state,
      subscribe: (l: (s: AuthState) => void) => {
        listeners.add(l);
        return () => {
          listeners.delete(l);
        };
      }
    },
    client: {
      dispose: vi.fn(),
      online: api,
      send: vi.fn(),
      subscribe: vi.fn((l: (e: unknown) => void) => {
        events.add(l);
        return () => {
          events.delete(l);
        };
      })
    },
    config: { apiUrl: "http://x", ...(dev ? {} : { authClientId: "c", authDomain: "d" }) }
  } as unknown as Remote;
  const switchClient = vi.fn();
  const push = (g: OnlineGame): void => {
    act(() => {
      games.forEach((l) => {
        l(g);
      });
    });
  };
  const setUnsaved = (u: boolean): void => {
    act(() => {
      unsaved.forEach((l) => {
        l(u);
      });
    });
  };
  const emit = (e: unknown): void => {
    act(() => {
      events.forEach((l) => {
        l(e);
      });
    });
  };
  return { api, emit, push, remote, setUnsaved, signIn, signOut, switchClient };
}

function show(s: ReturnType<typeof setup>, path = "/online", store = testStore(), attached?: OnlineGame) {
  const user = userEvent.setup();
  render(
    <Provider store={store}>
      <RegistryContext value={testRegistry()}>
        <OnlineProvider configured load={() => Promise.resolve(s.remote)} switchClient={s.switchClient}>
          {attached === undefined ? null : <Attach game={attached} remote={s.remote} />}
          <MemoryRouter initialEntries={[path]}>
            <App />
          </MemoryRouter>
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
    expect(await screen.findByRole("button", { name: t("home.menu.online") })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: t("home.menu.local") })).toBeInTheDocument();
  });
  it("offers the way back to a game left behind, asking for sign-in when signed out", async () => {
    window.localStorage.setItem("spanish-diplomacy.lastgame", "g1");
    const s = setup({ auth: { kind: "signed-out" } });
    const { user } = show(s, "/");
    expect(await screen.findByText(/Sign in to go back to it/u)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: t("onlineMore.continue.signIn") }));
    expect(await screen.findByRole("heading", { name: "Sign in" })).toBeInTheDocument();
    window.localStorage.removeItem("spanish-diplomacy.lastgame");
  });
  it("shows nothing online without it", async () => {
    render(
      <Provider store={testStore()}>
        <RegistryContext value={testRegistry()}>
          <OnlineProvider configured load={() => Promise.resolve(undefined)} switchClient={vi.fn()}>
            <MemoryRouter>
              <App />
            </MemoryRouter>
          </OnlineProvider>
        </RegistryContext>
      </Provider>
    );
    expect(await screen.findByRole("button", { name: t("home.menu.local") })).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByRole("button", { name: t("home.menu.online") })).toBeNull();
    });
  });
  it("shows nothing online when not configured", () => {
    render(
      <Provider store={testStore()}>
        <RegistryContext value={testRegistry()}>
          <MemoryRouter>
            <App />
          </MemoryRouter>
        </RegistryContext>
      </Provider>
    );
    expect(screen.queryByRole("button", { name: t("home.menu.online") })).toBeNull();
  });
  it("goes to the games", async () => {
    const s = setup();
    const { user } = show(s, "/");
    await user.click(await screen.findByRole("button", { name: t("home.menu.online") }));
    expect(await screen.findByRole("heading", { name: "Your games" })).toBeInTheDocument();
  });
});

describe("sign in", () => {
  it("asks for a name with the local API and signs in", async () => {
    const s = setup({ auth: { kind: "signed-out" } });
    const { user } = show(s);
    await user.type(await screen.findByLabelText(/Your name/u), "bob");
    await user.click(screen.getByRole("button", { name: "Login" }));
    expect(s.signIn).toHaveBeenCalledWith("bob");
    expect(await screen.findByRole("heading", { name: "Your games" })).toBeInTheDocument();
  });
  it("has Google's button otherwise, and keeps the code across the page", async () => {
    const s = setup({ auth: { kind: "signed-out" }, dev: false });
    const { user } = show(s, "/online/join/ABCD2345");
    expect(await screen.findByText(/code ABCD2345/u)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: t("online.signIn.googleLabel") }));
    expect(s.signIn).toHaveBeenCalled();
    expect(window.sessionStorage.length).toBe(1);
  });
  it("says kindly when the account is not on the list", async () => {
    const s = setup({ auth: { kind: "signed-out" }, dev: false });
    const { SignIn } = await import("../../../main/screens/online/SignIn");
    render(
      <MemoryRouter>
        <SignIn auth={s.remote.auth} dev={false} search="?error=access_denied" />
      </MemoryRouter>
    );
    expect(screen.getByRole("alert")).toHaveTextContent(t("online.signIn.refused"));
  });
  it("goes back", async () => {
    const s = setup({ auth: { kind: "signed-out" } });
    const { user } = show(s);
    await user.click(await screen.findByRole("button", { name: "Back" }));
    expect(await screen.findByRole("button", { name: t("home.menu.local") })).toBeInTheDocument();
  });
});

const nameField = /^Name/u; // wording-ok: the field's own label, its hint follows

describe("your name", () => {
  it("is asked for before the games the first time, and saved", async () => {
    const s = setup({ online: { profile: vi.fn(() => Promise.resolve(ok({}))) } });
    const { user } = show(s);
    expect(await screen.findByRole("heading", { name: t("online.name.title") })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: t("online.games.title") })).toBeNull();
    await user.type(screen.getByLabelText(nameField), "Ana Lopez");
    await user.click(screen.getByRole("button", { name: t("online.name.save") }));
    expect(s.api.setName).toHaveBeenCalledWith("Ana Lopez");
    expect(await screen.findByRole("heading", { name: t("online.games.title") })).toBeInTheDocument();
  });
  it("is checked here before it is sent, and a refusal is said in words", async () => {
    const taken = vi.fn(() => Promise.resolve(no("name-taken")));
    const s = setup({ online: { profile: vi.fn(() => Promise.resolve(ok({}))), setName: taken } });
    const { user } = show(s);
    await user.type(await screen.findByLabelText(nameField), "x!");
    await user.click(screen.getByRole("button", { name: t("online.name.save") }));
    expect(await screen.findByText(t("online.name.invalid"))).toBeInTheDocument();
    expect(taken).not.toHaveBeenCalled();
    await user.clear(screen.getByLabelText(nameField));
    await user.type(screen.getByLabelText(nameField), "Ana");
    await user.click(screen.getByRole("button", { name: t("online.name.save") }));
    expect(await screen.findByText(t("online.name.taken"))).toBeInTheDocument();
  });
  it("is asked of the server once, not at every online screen", async () => {
    const s = setup();
    const { user } = show(s);
    await user.click(await screen.findByRole("button", { name: "New" }));
    expect(await screen.findByRole("heading", { name: "New game" })).toBeInTheDocument();
    expect(s.api.profile).toHaveBeenCalledTimes(1);
  });
  it("is changed from Settings, the screen opening with the name it has", async () => {
    const s = setup();
    const { user } = show(s, "/settings");
    await user.click(await screen.findByRole("button", { name: t("home.settingsScreen.nameChange") }));
    const field = await screen.findByLabelText(nameField);
    expect(field).toHaveValue("Ana");
    await user.clear(field);
    await user.type(field, "Ana B");
    await user.click(screen.getByRole("button", { name: t("online.name.save") }));
    expect(s.api.setName).toHaveBeenCalledWith("Ana B");
    expect(await screen.findByRole("heading", { name: t("home.settings") })).toBeInTheDocument();
  });
  it("shows on lobby seats, with the host in the games list", async () => {
    const named = game({
      host: false,
      hostName: "Ana Lopez",
      seats: [
        {
          factionId: f("republic"),
          holder: "PERSON",
          mine: false,
          host: true,
          planning: true,
          ready: false,
          name: "Ana Lopez"
        },
        { factionId: f("north"), holder: "OPEN", mine: false, host: false, planning: false, ready: false },
        { factionId: f("south"), holder: "OPEN", mine: false, host: false, planning: false, ready: false }
      ]
    });
    const s = setup({
      online: { list: vi.fn(() => Promise.resolve(ok([named]))), open: vi.fn(() => Promise.resolve(ok(named))) }
    });
    const { user } = show(s);
    const row = await screen.findByRole("button", { name: /Spain/u });
    expect(row).toHaveTextContent(t("online.games.host", { name: "Ana Lopez" }));
    await user.click(row);
    expect(await screen.findByText("Ana Lopez")).toBeInTheDocument();
  });
});

describe("your games", () => {
  it("says so in one line when empty, and offers New game and Join", async () => {
    const s = setup();
    show(s);
    expect(await screen.findByText(t("online.games.empty"))).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "New" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: t("online.games.join") })).toBeInTheDocument();
  });
  it("lists games, the one waiting on you first", async () => {
    const waiting = game({
      gameId: id("g2"),
      host: false,
      status: "PLAYING",
      turnNumber: 4,
      deadline: Date.now() + 3 * 3_600_000
    });
    const lobby = game({ gameId: id("g1") });
    const paused = game({ gameId: id("g3"), status: "STOPPED" });
    const s = setup({ online: { list: vi.fn(() => Promise.resolve(ok([paused, lobby, waiting]))) } });
    const { user } = show(s);
    const rows = await screen.findAllByRole("button", { name: /Spain/u });
    expect(rows[0]).toHaveTextContent(t("online.status.you"));
    expect(rows[0]).toHaveTextContent("left");
    expect(rows[0]).toHaveTextContent("Turn 4");
    expect(rows[1]).toHaveTextContent(t("online.status.lobby"));
    expect(rows[2]).toHaveTextContent("Paused");
    await user.click(rows[1]!);
    expect(await screen.findByRole("heading", { name: "Spain, July 1936" })).toBeInTheDocument();
  });
  it("lists a game being set up with the lobbies, and one the server gave up on last", async () => {
    const making = game({ gameId: id("g1"), status: "SETTING_UP", version: 0 });
    const broken = game({ gameId: id("g2"), status: "STUCK" });
    const lobby = game({ gameId: id("g3") });
    const s = setup({ online: { list: vi.fn(() => Promise.resolve(ok([broken, making, lobby]))) } });
    show(s);
    const rows = await screen.findAllByRole("button", { name: /Spain/u });
    expect(rows.map((row) => row.textContent)).toEqual([
      expect.stringContaining(t("online.status.settingUp")),
      expect.stringContaining(t("online.status.lobby")),
      expect.stringContaining(t("online.status.stuck"))
    ]);
    expect(rows[0]).not.toHaveTextContent("Turn");
  });
  it("says what is happening and what failed, in words", async () => {
    let first = true;
    const list = vi.fn(() => {
      if (first) {
        first = false;
        return Promise.resolve(no("network"));
      }
      return Promise.resolve(ok([]));
    });
    const s = setup({ online: { list } });
    const { user } = show(s);
    expect(await screen.findByRole("alert")).toHaveTextContent(t("remote.network"));
    await user.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText(t("online.games.empty"))).toBeInTheDocument();
  });
  it("shows the loading words first, and signs out", async () => {
    const s = setup({ online: { list: vi.fn(() => new Promise<never>(() => undefined)) } });
    const { user } = show(s);
    expect(await screen.findByText(`${t("online.games.loading")}…`)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: t("online.signOut") }));
    expect(s.signOut).toHaveBeenCalled();
  });
  it("words every row status", () => {
    const now = 1000;
    expect(gameStatus(game({ status: "ENDED" }), now).key).toBe("ended");
    expect(
      gameStatus(
        game({
          status: "PLAYING",
          seats: [{ factionId: f("a"), holder: "PERSON", mine: true, host: false, planning: false, ready: false }]
        }),
        now
      ).key
    ).toBe("sent");
    expect(gameStatus(game({ status: "PLAYING", seats: [] }), now).key).toBe("others");
  });
});

describe("new game", () => {
  it("creates a game with the chosen timer and goes to its lobby", async () => {
    const s = setup();
    const { user } = show(s, "/online/new");
    await user.click(await screen.findByLabelText(t("online.timer.1440")));
    await user.click(screen.getByRole("button", { name: "Create game" }));
    expect(s.api.create).toHaveBeenCalledWith(expect.objectContaining({ timerMinutes: 1440 }));
    expect(await screen.findByRole("tab", { name: t("online.lobby.tabSides") })).toBeInTheDocument();
  });
  it("says why a game could not be made", async () => {
    const s = setup({ online: { create: vi.fn(() => Promise.resolve(no("busy"))) } });
    const { user } = show(s, "/online/new");
    await user.click(await screen.findByRole("button", { name: "Create game" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("busy");
    await user.selectOptions(screen.getByLabelText(t("online.new.side")), "north");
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
    await user.click(screen.getByRole("button", { name: t("online.lobby.copy") }));
    expect(await screen.findByText(t("online.lobby.copied"))).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: t("online.lobby.copyLink") }));
    expect(await navigator.clipboard.readText()).toContain("?join=ABCD2345");
    await user.click(
      screen.getByRole("button", { name: t("online.lobby.leaveSide", { side: "Republican Government" }) })
    );
    expect(s.api.leaveSeat).toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: t("online.lobby.start") }));
    expect(s.api.start).toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: t("online.lobby.cancel") }));
    await user.click(screen.getByRole("button", { name: t("online.lobby.keep") }));
    await user.click(screen.getByRole("button", { name: t("online.lobby.cancel") }));
    await user.click(screen.getAllByRole("button", { name: t("online.lobby.cancel") })[0]!);
    expect(s.api.deleteGame).toHaveBeenCalled();
  });
  it("uses the share sheet where there is one", async () => {
    const share = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, "share", { configurable: true, value: share });
    const s = setup();
    const { user } = show(s, "/online/game/g1");
    await user.click(await screen.findByRole("button", { name: t("online.lobby.share") }));
    expect(share).toHaveBeenCalledWith(expect.objectContaining({ url: expect.stringContaining("join=ABCD2345") }));
  });
  describe("ready, start and chat", () => {
    const seatOf = (
      factionId: string,
      over: Partial<OnlineGame["seats"][number]> = {}
    ): OnlineGame["seats"][number] => ({
      factionId: f(factionId),
      holder: "PERSON",
      host: false,
      mine: false,
      planning: true,
      ready: false,
      ...over
    });
    const hosting = (guestReady: boolean): OnlineGame =>
      game({
        seats: [
          seatOf("republic", { host: true, mine: true }),
          seatOf("north", { ready: guestReady }),
          seatOf("south", { holder: "OPEN", planning: false })
        ]
      });
    const guesting = (ready: boolean): OnlineGame =>
      game({
        host: false,
        seats: [
          seatOf("republic", { host: true }),
          seatOf("north", { mine: true, ready }),
          seatOf("south", { holder: "OPEN" })
        ]
      });
    const line = (n: number, mine: boolean, text: string): LobbyMessage => ({
      author: f("north"),
      id: String(n),
      mine,
      text
    });

    it("the host sees Start disabled until the guest is ready", async () => {
      const s = setup({ online: { open: vi.fn(() => Promise.resolve(ok(hosting(false)))) } });
      show(s, "/online/game/g1");
      const start = await screen.findByRole("button", { name: t("online.lobby.start") });
      expect(start).toBeDisabled();
      s.push({ ...hosting(true), version: 2 });
      await waitFor(() => {
        expect(screen.getByRole("button", { name: t("online.lobby.start") })).toBeEnabled();
      });
      expect(screen.getByText(t("online.lobby.allReady"))).toBeInTheDocument();
    });
    it("a guest presses Ready and sees it pressed", async () => {
      const s = setup({
        online: {
          open: vi.fn(() => Promise.resolve(ok(guesting(false)))),
          setReady: vi.fn(() => Promise.resolve(ok(guesting(true))))
        }
      });
      const { user } = show(s, "/online/game/g1");
      const ready = await screen.findByRole("button", { name: t("online.lobby.ready") });
      expect(ready).toHaveAttribute("aria-pressed", "false");
      expect(screen.getByText(t("online.lobby.readyHint"))).toBeInTheDocument();
      await user.click(ready);
      expect(s.api.setReady).toHaveBeenCalledWith(id("g1"), true);
      await waitFor(() => {
        expect(screen.getByRole("button", { name: t("online.lobby.ready") })).toHaveAttribute("aria-pressed", "true");
      });
      expect(screen.getByText(t("online.lobby.readyWait"))).toBeInTheDocument();
    });
    it("a guest with a side switches to another open one", async () => {
      const s = setup({ online: { open: vi.fn(() => Promise.resolve(ok(guesting(false)))) } });
      const { user } = show(s, "/online/game/g1");
      await user.click(await screen.findByRole("button", { name: /^Take /u }));
      expect(s.api.takeSeat).toHaveBeenCalledWith(id("g1"), f("south"), undefined, { move: true });
    });
    it("chat shows the table's lines, sends one, and counts unread on the Chat tab", async () => {
      const said = [line(1, false, "Hello there")];
      const s = setup({
        online: {
          lobbyChat: vi.fn(() => Promise.resolve(ok(said))),
          open: vi.fn(() => Promise.resolve(ok(guesting(false)))),
          sayInLobby: vi.fn(() => Promise.resolve(ok([...said, line(2, true, "Hi back")])))
        }
      });
      const { user } = show(s, "/online/game/g1");
      const chat = await screen.findByRole("tab", { name: t("online.lobby.unread", { count: "1" }) });
      await user.click(chat);
      expect(await screen.findByText("Hello there")).toBeInTheDocument();
      // Read now: no badge while the tab is open.
      expect(screen.getByRole("tab", { name: t("online.lobby.tabChat") })).toBeInTheDocument();
      const box = screen.getByPlaceholderText(t("online.lobby.chatPlaceholder"));
      expect(screen.getByRole("button", { name: t("online.lobby.chatSend") })).toBeDisabled();
      await user.type(box, "Hi back");
      await user.click(screen.getByRole("button", { name: t("online.lobby.chatSend") }));
      expect(s.api.sayInLobby).toHaveBeenCalledWith(id("g1"), f("north"), 1, "Hi back");
      expect(await screen.findByText("Hi back")).toBeInTheDocument();
      expect(box).toHaveValue("");
    });
    it("a person with no side is asked to take one before chatting", async () => {
      const none = game({
        host: false,
        seats: [seatOf("republic", { host: true }), seatOf("north", { holder: "OPEN" })]
      });
      const s = setup({ online: { open: vi.fn(() => Promise.resolve(ok(none))) } });
      const { user } = show(s, "/online/game/g1");
      await user.click(await screen.findByRole("tab", { name: t("online.lobby.tabChat") }));
      expect(screen.getByText(t("online.lobby.chatNoSide"))).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: t("online.lobby.ready") })).toBeNull();
    });
  });
  it("shows a guest the seats and the wait, and takes a side", async () => {
    const guest = game({
      host: false,
      seats: [
        { factionId: f("republic"), holder: "PERSON", mine: false, host: false, planning: true, ready: false },
        { factionId: f("north"), holder: "OPEN", mine: false, host: false, planning: false, ready: false },
        { factionId: f("south"), holder: "COMPUTER", mine: false, host: false, planning: false, ready: false }
      ]
    });
    const s = setup({ online: { open: vi.fn(() => Promise.resolve(ok(guest))) } });
    const { user } = show(s, "/online/game/g1");
    expect(await screen.findByText(t("online.lobby.guestNote"))).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: t("online.lobby.start") })).toBeNull();
    expect(screen.getByText(t("online.lobby.player"))).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /^Take Northern/u }));
    expect(s.api.takeSeat).toHaveBeenCalled();
  });
  it("says the seat is taken, in place", async () => {
    const guest = game({
      host: false,
      seats: [{ factionId: f("north"), holder: "OPEN", mine: false, host: false, planning: false, ready: false }]
    });
    const s = setup({
      online: {
        open: vi.fn(() => Promise.resolve(ok(guest))),
        takeSeat: vi.fn(() => Promise.resolve(no("seat-taken")))
      }
    });
    const { user } = show(s, "/online/game/g1");
    await user.click(await screen.findByRole("button", { name: /^Take Northern/u }));
    expect(await screen.findByRole("alert")).toHaveTextContent("already taken");
  });
  it("follows the lobby as it changes", async () => {
    const s = setup();
    show(s, "/online/game/g1");
    await screen.findByText("ABCD2345");
    s.push(
      game({
        seats: [
          { factionId: f("republic"), holder: "PERSON", mine: true, host: false, planning: true, ready: false },
          { factionId: f("north"), holder: "PERSON", mine: false, host: false, planning: true, ready: false }
        ]
      })
    );
    expect(await screen.findByText(t("online.lobby.player"))).toBeInTheDocument();
  });
  it("tells why it could not be opened, and tries again", async () => {
    let first = true;
    const open = vi.fn(() => {
      if (first) {
        first = false;
        return Promise.resolve(no("unknown-game"));
      }
      return Promise.resolve(ok(game()));
    });
    const s = setup({ online: { open } });
    const { user } = show(s, "/online/game/g1");
    expect(await screen.findByRole("alert")).toHaveTextContent(t("remote.unknownGame"));
    await user.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("ABCD2345")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Back" }));
    expect(s.api.close).toHaveBeenCalled();
  });
  it("opens a game under way", async () => {
    const playing = game({ status: "PLAYING" });
    const s = setup({ online: { open: vi.fn(() => Promise.resolve(ok(playing))) } });
    show(s, "/online/game/g1");
    expect(await screen.findByText(`${t("online.lobby.loading")}…`)).toBeInTheDocument();
  });
});

describe("join", () => {
  it("a typed code joins the first open side and opens the lobby", async () => {
    const open = game({
      host: false,
      seats: [
        { factionId: f("republic"), holder: "PERSON", mine: false, host: true, planning: true, ready: false },
        { factionId: f("north"), holder: "OPEN", mine: false, host: false, planning: false, ready: false },
        { factionId: f("south"), holder: "OPEN", mine: false, host: false, planning: false, ready: false }
      ]
    });
    const s = setup({ online: { find: vi.fn(() => Promise.resolve(ok(open))) } });
    const { user } = show(s, "/online/join");
    await user.type(await screen.findByLabelText(/Invite code/u), "abcd-2345");
    await user.click(screen.getByRole("button", { name: t("online.join.find") }));
    expect(await screen.findByRole("tab", { name: t("online.lobby.tabSides") })).toBeInTheDocument();
    expect(s.api.takeSeat).toHaveBeenCalledWith(id("g1"), f("north"), "ABCD2345");
  });
  it("tells why a side could not be taken, in place", async () => {
    const open = game({
      host: false,
      seats: [{ factionId: f("republic"), holder: "OPEN", mine: false, host: false, planning: false, ready: false }]
    });
    const s = setup({
      online: { find: vi.fn(() => Promise.resolve(ok(open))), takeSeat: vi.fn(() => Promise.resolve(no("seat-taken"))) }
    });
    show(s, "/online/join/ABCD2345");
    expect(await screen.findByRole("alert")).toHaveTextContent(t("remote.seatTaken"));
  });
  it("tries the next open side when someone takes the first one", async () => {
    const seats = [
      { factionId: f("republic"), holder: "PERSON" as const, mine: false, host: true, planning: true, ready: false },
      { factionId: f("north"), holder: "OPEN" as const, mine: false, host: false, planning: false, ready: false },
      { factionId: f("south"), holder: "OPEN" as const, mine: false, host: false, planning: false, ready: false }
    ];
    const lost = game({ host: false, seats });
    const later = game({ host: false, seats: [seats[0]!, { ...seats[1]!, holder: "PERSON" as const }, seats[2]!] });
    const find = vi.fn().mockResolvedValueOnce(ok(lost)).mockResolvedValue(ok(later));
    const takeSeat = vi.fn().mockResolvedValueOnce(no("seat-taken")).mockResolvedValue(ok(game()));
    const s = setup({ online: { find, takeSeat } });
    show(s, "/online/join/ABCD2345");
    expect(await screen.findByRole("tab", { name: t("online.lobby.tabSides") })).toBeInTheDocument();
    expect(takeSeat).toHaveBeenNthCalledWith(1, id("g1"), f("north"), "ABCD2345");
    expect(takeSeat).toHaveBeenNthCalledWith(2, id("g1"), f("south"), "ABCD2345");
  });
  it("says so when every side of a lobby is taken", async () => {
    const full = game({
      host: false,
      seats: [{ factionId: f("republic"), holder: "PERSON", mine: false, host: true, planning: true, ready: false }]
    });
    const s = setup({ online: { find: vi.fn(() => Promise.resolve(ok(full))) } });
    show(s, "/online/join/ABCD2345");
    expect(await screen.findByText(t("online.join.allTaken"))).toBeInTheDocument();
    expect(s.api.takeSeat).not.toHaveBeenCalled();
  });
  it("looks up a code from a link at once", async () => {
    const s = setup();
    show(s, "/online/join/ABCD2345");
    expect(await screen.findByRole("tab", { name: t("online.lobby.tabSides") })).toBeInTheDocument();
    expect(s.api.find).toHaveBeenCalledWith({ inviteCode: "ABCD2345" });
  });
  it("says a short code is not one, and that an unknown game is not found", async () => {
    const s = setup({ online: { find: vi.fn(() => Promise.resolve(no("unknown-game"))) } });
    const { user } = show(s, "/online/join");
    await user.type(await screen.findByLabelText(/Invite code/u), "AB");
    await user.click(screen.getByRole("button", { name: t("online.join.find") }));
    expect(await screen.findByRole("alert")).toHaveTextContent("8 letters");
    await user.clear(screen.getByLabelText(/Invite code/u));
    await user.type(screen.getByLabelText(/Invite code/u), "ZZZZ2222");
    await user.click(screen.getByRole("button", { name: t("online.join.find") }));
    expect(await screen.findByText(/could not be found/u)).toBeInTheDocument();
  });
  it("asks to take over a computer's side of a game under way", async () => {
    const started = game({
      host: false,
      status: "PLAYING",
      seats: [
        { factionId: f("republic"), holder: "PERSON", mine: false, host: false, planning: true, ready: false },
        { factionId: f("north"), holder: "COMPUTER", mine: false, host: false, planning: false, ready: false },
        { factionId: f("south"), holder: "COMPUTER", mine: false, host: false, planning: false, ready: false }
      ]
    });
    const s = setup({ online: { find: vi.fn(() => Promise.resolve(ok(started))) } });
    const { user } = show(s, "/online/join/ABCD2345");
    await user.click((await screen.findAllByRole("button", { name: /^Ask to take over/ }))[0]!);
    expect(s.api.requestSeat).toHaveBeenCalled();
    expect(await screen.findByText(/Request sent/u)).toBeInTheDocument();
  });
  it("tells a player whose request was allowed which side they have, and offers Start playing", async () => {
    const taken = game({
      host: false,
      status: "PLAYING",
      seats: [
        { factionId: f("republic"), holder: "PERSON", mine: false, host: false, planning: true, ready: false },
        { factionId: f("north"), holder: "PERSON", mine: true, host: false, planning: true, ready: false },
        { factionId: f("south"), holder: "COMPUTER", mine: false, host: false, planning: false, ready: false }
      ]
    });
    const s = setup({ online: { find: vi.fn(() => Promise.resolve(ok(taken))) } });
    show(s, "/online/join/ABCD2345");
    expect(await screen.findByText(/You have Northern Insurgent Command\. Play\./u)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: t("onlineMore.join.play") })).toBeInTheDocument();
  });
  it("goes straight to the lobby of a game the player is already in", async () => {
    const s = setup({ online: { find: vi.fn(() => Promise.resolve(ok(game()))) } });
    show(s, "/online/join/ABCD2345");
    expect(await screen.findByRole("tab", { name: t("online.lobby.tabSides") })).toBeInTheDocument();
    expect(s.api.takeSeat).not.toHaveBeenCalled();
  });
});

describe("a game under way", () => {
  const playing = (over: Partial<OnlineGame> = {}): OnlineGame =>
    game({
      status: "PLAYING",
      deadline: Date.now() + 90_000,
      seats: [
        { factionId: f("republic"), holder: "PERSON", mine: true, host: false, planning: false, ready: false },
        {
          factionId: f("north"),
          holder: "PERSON",
          mine: false,
          host: false,
          planning: true,
          ready: false,
          requested: false
        },
        {
          factionId: f("south"),
          holder: "COMPUTER",
          mine: false,
          host: false,
          planning: false,
          ready: false,
          requested: true
        }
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
    const cover = await screen.findByRole("dialog", { name: t("online.stopped.title") });
    expect(cover).toHaveTextContent(t("online.stopped.idle"));
    expect(cover).toHaveTextContent(t("online.stopped.hostCan"));
    await user.click(within(cover).getByRole("button", { name: t("online.stopped.resume") }));
    expect(s.api.start).toHaveBeenCalled();
  });
  it("words each reason, and a guest cannot resume", async () => {
    const { s, store, user } = await inGame();
    s.push(playing({ host: false, reason: "host", status: "STOPPED" }));
    expect(await screen.findByText(/the host stopped the game/u)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: t("online.stopped.resume") })).toBeNull();
    expect(screen.getByText(/The host can resume it/u)).toBeInTheDocument();
    s.push(playing({ reason: "needs-version", status: "STOPPED", version: 3 }));
    expect(await screen.findByText(/newer version of the rules/u)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: t("online.stopped.resume") })).toBeNull();
    s.push(playing({ status: "STOPPED", version: 4 }));
    expect(await screen.findByText(/Paused\. You can resume/u)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Games" }));
    expect(await screen.findByRole("heading", { name: "Your games" })).toBeInTheDocument();
    // Once there, where the player went is forgotten: a stale link to Orders goes to the start screen.
    await waitFor(() => {
      expect(store.getState().ui.afterGame).toBeUndefined();
    });
    cleanup();
    show(s, "/orders", store);
    expect(await screen.findByRole("button", { name: t("home.menu.online") })).toBeInTheDocument();
  });
  it("shows who is still planning, and the host's request with Allow and Decline", async () => {
    const { s, user } = await inGame();
    s.push(playing());
    const chip = await screen.findByRole("button", { name: /Request/u });
    expect(chip).toBeInTheDocument();
    await user.click(chip);
    const sheet = await screen.findByRole("dialog", { name: "Orders sent" });
    // Your own side says "You", the other person is "Player 2" (the server holds no names).
    expect(within(sheet).getByText(`${t("online.game.you")}: ${t("online.game.sent")}`)).toBeInTheDocument();
    expect(within(sheet).getByText(t("online.game.player", { n: "2: Still planning" }))).toBeInTheDocument();
    expect(within(sheet).getByText(/Turn ends in 1:/u)).toBeInTheDocument();
    await user.click(within(sheet).getByRole("button", { name: t("online.game.allow") }));
    expect(s.api.answerSeatRequest).toHaveBeenCalledWith(id("g1"), "south", true);
    await user.click(within(sheet).getByRole("button", { name: t("online.game.decline") }));
    expect(s.api.answerSeatRequest).toHaveBeenLastCalledWith(id("g1"), "south", false);
    await user.click(within(sheet).getByRole("button", { name: "Close" }));
  });
  it("says quietly when orders are not saved yet", async () => {
    const { s } = await inGame();
    s.setUnsaved(true);
    expect(await screen.findByText(t("online.unsaved"))).toBeInTheDocument();
    s.setUnsaved(false);
    await waitFor(() => {
      expect(screen.queryByText(t("online.unsaved"))).toBeNull();
    });
    // Then "Saved." for a moment, and nothing.
    expect(screen.getByText(t("onlineMore.saved"))).toBeInTheDocument();
    await waitFor(
      () => {
        expect(screen.queryByText(t("onlineMore.saved"))).toBeNull();
      },
      { timeout: 4000 }
    );
  });
  it("says plainly when the orders were changed on another device", async () => {
    const { s, user } = await inGame();
    s.emit({ kind: "refused", refusal: { code: "orders-changed", online: true } });
    expect(await screen.findByRole("alert")).toHaveTextContent(/another device|changed/u);
    await user.click(screen.getByRole("button", { name: t("online.changed.ok") }));
    await waitFor(() => {
      expect(screen.queryByRole("button", { name: t("online.changed.ok") })).toBeNull();
    });
  });
  it("counts the orders sent, and has Sign out in Menu", async () => {
    const { s, user } = await inGame();
    s.push(playing({ deadline: undefined as never, host: false }));
    expect(await screen.findByRole("button", { name: /1 of 2 sent/u })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Menu" }));
    await user.click(await screen.findByRole("button", { name: t("online.signOut") }));
    expect(s.signOut).toHaveBeenCalled();
  });
});

describe("a game under way: orders and Menu", () => {
  const live = game({
    status: "PLAYING",
    seats: [
      { factionId: f("republic"), holder: "PERSON", mine: true, host: false, planning: true, ready: false },
      { factionId: f("north"), holder: "COMPUTER", mine: false, host: false, planning: false, ready: false },
      { factionId: f("south"), holder: "COMPUTER", mine: false, host: false, planning: false, ready: false }
    ]
  });
  it("closes the Orders list once this side's orders are sent, and the map shows", async () => {
    const s = setup();
    const store = plannedStore();
    const { user } = show(s, "/orders", store, live);
    await user.click(await screen.findByRole("button", { name: t("shell.bar.endTurn") }));
    expect(await screen.findByRole("complementary", { name: "Orders" })).toBeInTheDocument();
    const view = store.getState().game.view ?? (await import("./support")).viewOf();
    act(() => {
      store.dispatch(viewReceived({ ...view, ready: [f("republic")] }));
    });
    await waitFor(() => {
      expect(screen.queryByRole("complementary", { name: "Orders" })).toBeNull();
    });
  });
  it("after Send says plainly that orders are sent and who the turn waits for, and offers Change orders", async () => {
    const s = setup();
    const store = plannedStore();
    const two = game({
      status: "PLAYING",
      deadline: Date.now() + 90_000,
      seats: [
        {
          factionId: f("republic"),
          holder: "PERSON",
          mine: true,
          host: false,
          planning: false,
          ready: false,
          reopenable: true
        },
        { factionId: f("north"), holder: "PERSON", mine: false, host: false, planning: true, ready: false },
        { factionId: f("south"), holder: "COMPUTER", mine: false, host: false, planning: false, ready: false }
      ]
    });
    const { user } = show(s, "/orders", store, two);
    await screen.findByRole("button", { name: t("shell.bar.endTurn") });
    const { viewOf } = await import("./support");
    act(() => {
      store.dispatch(
        viewReceived({ ...viewOf(), ready: [f("republic")], saved: { ended: true, orders: [], revision: 1 } })
      );
    });
    expect(await screen.findByText(/Orders sent\. Waiting for 1 other player\./u)).toBeInTheDocument();
    // The bar's button reads as done, and opens the list, which says so and offers Change orders.
    await user.click(screen.getByRole("button", { name: "Sent" }));
    expect(await screen.findByRole("complementary", { name: "Orders" })).toHaveTextContent("Change");
    expect(screen.queryByRole("button", { name: t("orders.sendOrders") })).toBeNull();
  });
  it("offers no Change orders once the server will not take the orders back, or time is up", async () => {
    const s = setup();
    const store = plannedStore();
    const stuck = game({
      status: "PLAYING",
      deadline: Date.now() + 90_000,
      seats: [
        { factionId: f("republic"), holder: "PERSON", mine: true, host: false, planning: false, ready: false },
        { factionId: f("north"), holder: "PERSON", mine: false, host: false, planning: true, ready: false },
        { factionId: f("south"), holder: "COMPUTER", mine: false, host: false, planning: false, ready: false }
      ]
    });
    show(s, "/orders", store, stuck);
    await screen.findByRole("button", { name: t("shell.bar.endTurn") });
    const { viewOf } = await import("./support");
    act(() => {
      store.dispatch(
        viewReceived({ ...viewOf(), ready: [f("republic")], saved: { ended: true, orders: [], revision: 1 } })
      );
    });
    expect(await screen.findByText(/Orders sent\. Waiting for 1 other player\./u)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Change" })).toBeNull();
  });
  it("offers the host Pause game when the server would allow it, and sends the pause", async () => {
    const s = setup();
    const store = plannedStore();
    const { viewOf } = await import("./support");
    act(() => {
      store.dispatch(viewReceived({ ...viewOf(), pausable: true }));
    });
    const { user } = show(s, "/orders", store, live);
    await user.click(await screen.findByRole("button", { name: "Menu" }));
    await user.click(await screen.findByRole("button", { name: t("online.pause") }));
    expect(s.remote.client.send).toHaveBeenCalledWith(
      expect.objectContaining({ command: expect.objectContaining({ kind: "pause" }), kind: "game" })
    );
  });
  it("does not offer it otherwise", async () => {
    const s = setup();
    const { user } = show(s, "/orders", plannedStore(), live);
    await user.click(await screen.findByRole("button", { name: "Menu" }));
    await screen.findByRole("button", { name: t("online.signOut") });
    expect(screen.queryByRole("button", { name: t("online.pause") })).toBeNull();
  });
});

describe("a tapped notification", () => {
  it("keeps the game across sign-in, and opens it after", async () => {
    const s = setup({ auth: { kind: "signed-out" }, dev: false });
    const { user } = show(s, "/online/game/g1");
    await user.click(await screen.findByRole("button", { name: t("online.signIn.googleLabel") }));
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
    expect(inviteLink("ABCD2345", { origin: "https://x.test", pathname: "/assets/" })).toBe(
      "https://x.test/assets/?join=ABCD2345"
    );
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
    expect(timeLeftText(0)).toBe(t("online.time.up"));
    expect(timeLeftText(65_000)).toBe("1:05");
    expect(timeLeftText(59_900)).toBe("1:00");
    expect(timeLeftText(3 * 3_600_000 + 20 * 60_000)).toBe("3 h 20 min");
    expect(timeLeftText(3 * 3_600_000 + 20 * 60_000, true)).toBe("3h 20min");
    expect(timeLeftText(2 * 86_400_000 + 5 * 3_600_000)).toBe("2 d 5 h");
    expect(timerWords(0)).toBe("No timer");
    // Turn 1 gets double time on the server, and the lobby says so.
    expect(turnTimeWords(10)).toBe(t("onlineMore.lobby.timerFirst", { first: "20 minutes", timer: "10 minutes" }));
    expect(turnTimeWords(30)).toBe(t("onlineMore.lobby.timerFirst", { first: "1 hour", timer: "30 minutes" }));
    expect(turnTimeWords(1440)).toBe(t("onlineMore.lobby.timerFirst", { first: "48 hours", timer: "24 hours" }));
    expect(turnTimeWords(4320)).toBe(t("onlineMore.lobby.timerFirst", { first: "6 days", timer: "3 days" }));
    expect(turnTimeWords(0)).toBe(t("online.game.noDeadline"));
    expect(timerWords(4320)).toBe("3 days");
    expect(timerWords(7)).toBe("7 min");
  });
  it("a shared link, opened signed out, takes a side and lands in the lobby after sign-in", async () => {
    window.history.replaceState(null, "", "/?join=ABCD2345");
    const joined = game({
      host: false,
      seats: [
        { factionId: f("republic"), holder: "PERSON", mine: false, host: true, planning: true, ready: false },
        { factionId: f("north"), holder: "OPEN", mine: false, host: false, planning: false, ready: false }
      ]
    });
    const mine = game({
      host: false,
      seats: [
        { factionId: f("republic"), holder: "PERSON", mine: false, host: true, planning: true, ready: false },
        { factionId: f("north"), holder: "PERSON", mine: true, host: false, planning: true, ready: false }
      ]
    });
    const s = setup({
      auth: { kind: "signed-out" },
      online: {
        find: vi.fn(() => Promise.resolve(ok(joined))),
        open: vi.fn(() => Promise.resolve(ok(mine))),
        takeSeat: vi.fn(() => Promise.resolve(ok(mine)))
      }
    });
    const { user } = show(s, "/");
    await user.type(await screen.findByLabelText(/Your name/u), "bob");
    await user.click(screen.getByRole("button", { name: "Login" }));
    expect(await screen.findByRole("tab", { name: t("online.lobby.tabSides") })).toBeInTheDocument();
    expect(await screen.findByText(t("online.lobby.you"))).toBeInTheDocument();
    window.history.replaceState(null, "", "/");
  });
  it("opens the join screen for a link at start", async () => {
    window.history.replaceState(null, "", "/?join=ABCD2345");
    const s = setup();
    show(s, "/");
    expect(await screen.findByRole("tab", { name: t("online.lobby.tabSides") })).toBeInTheDocument();
    window.history.replaceState(null, "", "/");
  });
});
