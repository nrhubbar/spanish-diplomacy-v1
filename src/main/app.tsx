import { type JSX, lazy, Suspense, useEffect } from "react";
import { Navigate, Outlet, Route, Routes, useLocation } from "react-router";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { GameLoadingScreen, gated } from "./components/GameLoading";
import { loadedScreens, loadGame } from "./runtime/seam";
import { useAppDispatch, useAppSelector, useSession } from "./hooks";
import { NotificationShelf } from "./notifications/NotificationShelf";
import { useOnline } from "./screens/online/OnlineContext";
import { SettingsScreen } from "./screens/SettingsScreen";
import { StartScreen } from "./screens/StartScreen";
import { returnHome } from "./state/gameActions";
import { addErrorNotification } from "./state/notificationSlice";
import { afterGameUsed } from "./state/uiSlice";
import { guardRoute, isPathAllowed, paths } from "./state/routing";
import { isInGame } from "./state/inGame";

const CreditsScreen = lazy(async () => ({ default: (await import("./screens/CreditsScreen")).CreditsScreen }));
const OnlineLinks = lazy(() => import("./screens/online/OnlineLinks"));
// Online play needs the game's registry and reducers, so its screens come after the game (`runtime/seam.ts`).
// `gated` shows a calm failure with Retry when the game cannot be fetched (offline before the worker cached it).
const OnlineRoutes = gated(() => import("./screens/online/OnlineRoutes"));
const OnlineLayer = lazy(() => import("./screens/online/OnlineLayer"));
const loadMapScreens = () => import("./screens/mapScreens");
const OrdersScreen = gated(async () => ({ default: (await loadMapScreens()).OrdersScreen }));
const ResultsScreen = gated(async () => ({ default: (await loadMapScreens()).ResultsScreen }));
// Setup and the hand-off are the game's own screens: they load with it, and on a link into a game route.
/** Where the game's screens are not there after the game loaded: a bug, shown as the error screen. */
function Missing(): never {
  throw new Error("The game's screens did not load.");
}
const LoadedSetup = gated(() => Promise.resolve({ default: loadedScreens()?.SetupScreen ?? Missing }));
const LoadedHandoff = gated(() => Promise.resolve({ default: loadedScreens()?.HandoffScreen ?? Missing }));
/** The game's screen at once when the game is in (a warmed start), else after loading it. */
function SetupScreen(): JSX.Element {
  const Ready = loadedScreens()?.SetupScreen;
  return Ready === undefined ? <LoadedSetup /> : <Ready />;
}
function HandoffScreen(): JSX.Element {
  const Ready = loadedScreens()?.HandoffScreen;
  return Ready === undefined ? <LoadedHandoff /> : <Ready />;
}

/** Starts loading the map screens once a game is being set up, so play never waits on them. */
function usePrefetchMapScreens(): void {
  const phase = useSession().phase;
  useEffect(() => {
    if (phase !== "idle")
      void loadGame()
        .then(loadMapScreens)
        .catch(() => undefined);
  }, [phase]);
}

/** The single redirect point: screens never decide where to go after a state change. */
function SessionGuard(): JSX.Element {
  const session = useSession();
  const afterGame = useAppSelector((root) => root.ui.afterGame);
  const location = useLocation();
  const dispatch = useAppDispatch();
  const allowed = isPathAllowed(session, location.pathname);
  // Where the player went after a game is used once: when they are there, it is forgotten.
  useEffect(() => {
    if (allowed && afterGame !== undefined) dispatch(afterGameUsed());
  }, [afterGame, allowed, dispatch]);
  return allowed ? <Outlet /> : <Navigate replace to={guardRoute(session, afterGame)} />;
}

/** The hash the page was opened with: a tapped notification names its game there (`#game=<id>`), before the router rewrites it. */
const openedWith = typeof window === "undefined" ? "" : window.location.hash;

/** Warn before a refresh or tab close discards a game in progress. An online game is kept on the server, so it needs no warning. */
function useLeaveWarning(): void {
  const online = useOnline().attached;
  const inGame = isInGame(useSession()) && !online;
  useEffect(() => {
    if (!inGame) return undefined;
    const warn = (event: BeforeUnloadEvent): void => {
      event.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => {
      window.removeEventListener("beforeunload", warn);
    };
  }, [inGame]);
}

export function App(): JSX.Element {
  const dispatch = useAppDispatch();
  useLeaveWarning();
  usePrefetchMapScreens();
  const session = useSession();
  const { configured, game } = useOnline();
  return (
    <>
      <ErrorBoundary
        onError={() => dispatch(addErrorNotification({ code: "screen-failed" }))}
        onReset={() => dispatch(returnHome())}
      >
        <Suspense fallback={<GameLoadingScreen />}>
          <Routes>
            <Route element={<SessionGuard />}>
              <Route element={<StartScreen />} path={paths.home} />
              <Route
                element={
                  <Suspense fallback={null}>
                    <CreditsScreen />
                  </Suspense>
                }
                path={paths.credits}
              />
              <Route element={<SettingsScreen />} path={paths.settings} />
              <Route element={<OnlineRoutes />} path={`${paths.online}/*`} />
              <Route element={<SetupScreen />} path={paths.setup} />
              <Route element={<HandoffScreen />} path={paths.handoff} />
              <Route element={<OrdersScreen />} path={paths.orders} />
              <Route element={<ResultsScreen />} path={paths.resolution} />
              <Route element={<ResultsScreen />} path={paths.gameOver} />
              <Route element={<Navigate replace to={paths.home} />} path="*" />
            </Route>
          </Routes>
          {game !== undefined && isInGame(session) ? <OnlineLayer /> : null}
        </Suspense>
      </ErrorBoundary>
      {configured ? (
        <Suspense fallback={null}>
          <OnlineLinks openedWith={openedWith} />
        </Suspense>
      ) : null}
      <NotificationShelf />
    </>
  );
}
