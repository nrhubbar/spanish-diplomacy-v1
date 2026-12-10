import { type JSX, type ReactNode, useEffect } from "react";
import { useNavigate } from "react-router";
import type { Remote } from "../../remote";
import { useAuthState } from "../../remote/useAuth";
import { paths } from "../../state/routing";
import "../../i18n/en/home";
import "../../i18n/en/online";
import { useT } from "../../i18n/useT";
import { useRemote } from "./useRemote";
import { refreshPushFor } from "./push";
import { SignIn } from "./SignIn";

interface GateProps {
  readonly children: (remote: Remote, name: string | undefined) => ReactNode;
  /** An invite code the player is on the way to: carried through sign-in. */
  readonly joinCode?: string | undefined;
  /** The game a route names: carried through sign-in. */
  readonly gameId?: string | undefined;
}

/** Loading online play, then signing in, before a screen that needs the player: says each in a few words. */
export function Gate({ children, gameId, joinCode }: GateProps): JSX.Element {
  const state = useRemote();
  const t = useT();
  const navigate = useNavigate();
  if (state.status === "loading") {
    return (
      <main aria-busy="true" className="screen card-screen online-screen">
        <p className="screen-copy" role="status">
          {t("online.loading.screen")}
          {"…"}
        </p>
      </main>
    );
  }
  if (state.status === "none") {
    return (
      <main aria-labelledby="online-none" className="screen card-screen online-screen">
        <h1 id="online-none">{t("home.start.online")}</h1>
        <p className="screen-copy" role="status">
          {t("online.unavailable")}
        </p>
        <div className="screen-actions">
          <button
            onClick={() => {
              void navigate(paths.home);
            }}
            type="button"
          >
            {t("online.back")}
          </button>
        </div>
      </main>
    );
  }
  return (
    <Signed gameId={gameId} joinCode={joinCode} remote={state.remote}>
      {children}
    </Signed>
  );
}

function Signed({ children, gameId, joinCode, remote }: GateProps & { readonly remote: Remote }): JSX.Element {
  const auth = useAuthState(remote.auth);
  const signedIn = auth.kind === "signed-in";
  useEffect(() => {
    if (signedIn) void refreshPushFor(remote);
  }, [remote, signedIn]);
  if (auth.kind === "signed-out")
    return (
      <SignIn auth={remote.auth} dev={remote.config.authDomain === undefined} gameId={gameId} joinCode={joinCode} />
    );
  return <>{children(remote, auth.name)}</>;
}
