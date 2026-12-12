import type { Phase, Session } from "./session";

export const paths = {
  credits: "/credits",
  gameOver: "/game-over",
  handoff: "/handoff",
  home: "/",
  online: "/online",
  orders: "/orders",
  resolution: "/resolution",
  settings: "/settings",
  setup: "/setup"
} as const;

/** Online play's own screens (`OnlineRoutes`), built in one place. */
export const onlinePaths = {
  game: (gameId: string): string => `${paths.online}/game/${encodeURIComponent(gameId)}`,
  games: paths.online,
  join: (code?: string): string =>
    code === undefined ? `${paths.online}/join` : `${paths.online}/join/${encodeURIComponent(code)}`,
  name: `${paths.online}/name`,
  new: `${paths.online}/new`
} as const;

/** Where the session goes when the screen shown is not its own: a player who left a game for online play goes to the games. */
export function guardRoute(session: Session, afterGame: "online" | undefined): string {
  return session.phase === "idle" && afterGame === "online" ? paths.online : routeForSession(session);
}

const phaseRoutes: Readonly<Record<Phase, string>> = {
  "game-over": paths.gameOver,
  handoff: paths.handoff,
  idle: paths.home,
  planning: paths.orders,
  resolution: paths.resolution,
  setup: paths.setup
};

/** The one place that maps session state to a screen. */
export function routeForSession(session: Session): string {
  return phaseRoutes[session.phase];
}

/** Settings and Credits are reachable at any time (Settings from the game's menu too); every other path must match the session. */
export function isPathAllowed(session: Session, pathname: string): boolean {
  // Online play's own screens (sign in, the games, the lobby) are outside any game: only while none is on screen.
  if (pathname === paths.online || pathname.startsWith(`${paths.online}/`)) return session.phase === "idle";
  return pathname === paths.settings || pathname === paths.credits || pathname === routeForSession(session);
}
