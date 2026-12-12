import { type JSX, useEffect, useState } from "react";
import type { Remote } from "../../remote";
import { useLocation, useNavigate } from "react-router";
import { useAuthState } from "../../remote/useAuth";
import "../../i18n/en/online";
import "../../i18n/en/onlineMore";
import { useT } from "../../i18n/useT";
import { onlinePaths, paths } from "../../state/routing";
import { joinCodeFromAddress, lastGame, takeGameId, takeJoinCode } from "./joinLink";
import { useOnline } from "./OnlineContext";
import { LucideIcon } from "../../components/icons/lucide";

/**
 * A link with `?join=CODE` opens the join screen for that code (after sign-in, if need be). The
 * code is read once from the address, which is cleaned; it is also kept across Google's page.
 */
function useJoinLink(): void {
  const navigate = useNavigate();
  const { configured } = useOnline();
  useEffect(() => {
    if (!configured) return;
    joinCodeFromAddress(window.location, (address) => {
      window.history.replaceState(null, "", address);
    });
    const code = takeJoinCode();
    if (code !== undefined) void navigate(onlinePaths.join(code), { replace: true });
    // A tapped notification's game, kept across Google's page: back from sign-in it opens that game.
    const game = takeGameId();
    if (game !== undefined) void navigate(onlinePaths.game(game), { replace: true });
  }, [configured, navigate]);
}

/**
 * A tapped notification opens the game it names: on a cold start from the address, while the app
 * runs from the worker's message. Through sign-in if need be (the online screens ask for it). The
 * push code loads on demand.
 */
function useNotificationLinks(openedWith: string): void {
  const navigate = useNavigate();
  const { configured } = useOnline();
  useEffect(() => {
    if (!configured) return undefined;
    let stop: (() => void) | undefined;
    let current = true;
    const open = (gameId: string): void => {
      void navigate(onlinePaths.game(gameId), { replace: true });
    };
    void import("../../pwa/push")
      .then(({ gameFromHash, onOpenGame }) => {
        if (!current) return;
        const cold = gameFromHash(openedWith);
        if (cold !== undefined) open(cold);
        if ("serviceWorker" in navigator) stop = onOpenGame(open, navigator.serviceWorker);
      })
      .catch(() => undefined);
    return () => {
      current = false;
      stop?.();
    };
  }, [configured, navigate, openedWith]);
}

/**
 * On Start, after a visit or a reload that left an online game behind: the way back. Signed out it
 * says so and offers "Sign in to continue" (the game's own address asks for the sign-in, then
 * opens the game); signed in it offers the game.
 */
function ContinueNote({ game, remote }: { readonly game: string; readonly remote: Remote }): JSX.Element {
  const t = useT();
  const navigate = useNavigate();
  const auth = useAuthState(remote.auth);
  const out = auth.kind === "signed-out";
  return (
    <div className="online-continue" role="status">
      <p>{out ? t("onlineMore.continue.signedOut") : t("onlineMore.continue.signedIn")}</p>
      <button
        className="with-icon"
        onClick={() => {
          void navigate(onlinePaths.game(game));
        }}
        type="button"
      >
        <LucideIcon name={out ? "log-in" : "play"} />
        {out ? t("onlineMore.continue.signIn") : t("onlineMore.continue.back")}
      </button>
    </div>
  );
}

/** Where the links into online play are read: a shared invite (`?join=`) and a tapped notification (`#game=`); and the way back to a game left behind. */
export default function OnlineLinks({ openedWith }: { readonly openedWith: string }): JSX.Element | null {
  useJoinLink();
  useNotificationLinks(openedWith);
  const { pathname } = useLocation();
  const { load } = useOnline();
  const [remote, setRemote] = useState<Remote | undefined>(undefined);
  const game = lastGame();
  const wanted = pathname === paths.home && game !== undefined;
  useEffect(() => {
    if (!wanted) return;
    let current = true;
    void load()
      .then((loaded) => {
        if (current) setRemote(loaded);
      })
      .catch(() => undefined);
    return () => {
      current = false;
    };
  }, [load, wanted]);
  return wanted && remote !== undefined ? <ContinueNote game={game} remote={remote} /> : null;
}
