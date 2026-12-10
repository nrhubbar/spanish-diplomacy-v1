import { createContext, useContext, useEffect, useState } from "react";
import type { OnlineGame } from "../../game/client";
import type { Remote } from "../../remote";

/**
 * What the screens know of online play, without loading any of it. The online client itself is
 * loaded on demand (`load`: a dynamic import of `src/main/remote/`), so a player who never plays
 * online never downloads it. This file is in the first chunk and stays small.
 */
export interface OnlineAccess {
  /** An online game is open: the store speaks to it, and `game` is its latest word. */
  readonly attached: boolean;
  /** Makes the online client the store's, and follows the open game. */
  readonly attach: (remote: Remote) => void;
  /** This build was given an online address, so Play online may be offered once the client has loaded. */
  readonly configured: boolean;
  /** The game that is open (its lobby, or the game under way); undefined outside one. */
  readonly game: OnlineGame | undefined;
  readonly load: () => Promise<Remote | undefined>;
  /** Back to the in-process host: stops watching the open game. */
  readonly release: () => void;
  readonly remote: Remote | undefined;
  /** Tells the screens a game's newest state (a lobby that has just answered). */
  readonly report: (game: OnlineGame) => void;
}

/**
 * Outside an `OnlineProvider` (a local-only build, a screen on its own): no online play. Every member
 * is real, so a screen that asks for the client hears "none" rather than throwing.
 */
const nothing: OnlineAccess = {
  attach: () => undefined,
  attached: false,
  configured: false,
  game: undefined,
  load: () => Promise.resolve(undefined),
  release: () => undefined,
  remote: undefined,
  report: () => undefined
};

export const OnlineContext = createContext<OnlineAccess>(nothing);

export function useOnline(): OnlineAccess {
  return useContext(OnlineContext);
}

/** The seat's holder has sent and the server would take the orders back now (more than one person, others still planning, not past the deadline). One source: the game as the server last described it. */
export function useCanChangeOrders(): boolean {
  const game = useOnlineGame();
  const [now, setNow] = useState(() => Date.now());
  const deadline = game?.deadline;
  useEffect(() => {
    if (deadline === undefined) return undefined;
    const timer = window.setInterval(() => {
      setNow(Date.now());
    }, 1000);
    return () => {
      window.clearInterval(timer);
    };
  }, [deadline]);
  return (
    game?.status === "PLAYING" &&
    game.seats.some((seat) => seat.mine && seat.reopenable === true) &&
    (deadline === undefined || deadline > now)
  );
}

/** The online game on screen, if any: the one place the game screens ask. */
export function useOnlineGame(): OnlineGame | undefined {
  return useContext(OnlineContext).game;
}
