import { type JSX, type ReactNode, useEffect, useState } from "react";
import { useNavigate } from "react-router";
import type { Remote } from "../../remote";
import { useAuthState } from "../../remote/useAuth";
import { paths } from "../../state/routing";
import "../../i18n/en/home";
import "../../i18n/en/online";
import { useT } from "../../i18n/useT";
import { useRemote } from "./useRemote";
import { refreshPushFor } from "./push";
import { NameScreen } from "./NameScreen";
import { SignIn } from "./SignIn";
import { LoadingText } from "../../components/LoadingText";

interface GateProps {
  readonly children: (remote: Remote, name: string | undefined) => ReactNode;
  /** An invite code the player is on the way to: carried through sign-in. */
  readonly joinCode?: string | undefined;
  /** The game a route names: carried through sign-in. */
  readonly gameId?: string | undefined;
  /** The screen asks for the name itself (Settings, Change): the first-time form is not put before it. */
  readonly skipName?: boolean | undefined;
}

/** The signed-in person each online client has seen to have a name: asked of the server once per sign-in. */
const namedUsers = new WeakMap<Remote, string>();

/** Loading online play, then signing in, before a screen that needs the player: says each in a few words. */
export function Gate({ children, gameId, joinCode, skipName }: GateProps): JSX.Element {
  const state = useRemote();
  const t = useT();
  const navigate = useNavigate();
  if (state.status === "loading") {
    return (
      <main aria-busy="true" className="screen card-screen online-screen">
        <p className="screen-copy" role="status">
          <LoadingText text={t("online.loading.screen")} />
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
    <Signed gameId={gameId} joinCode={joinCode} remote={state.remote} skipName={skipName}>
      {children}
    </Signed>
  );
}

function Signed({
  children,
  gameId,
  joinCode,
  remote,
  skipName
}: GateProps & { readonly remote: Remote }): JSX.Element {
  const auth = useAuthState(remote.auth);
  const t = useT();
  const signedIn = auth.kind === "signed-in";
  useEffect(() => {
    if (signedIn) void refreshPushFor(remote);
  }, [remote, signedIn]);
  // Whoever plays online has a name the others see: the first time there is none, it is asked for before anything else.
  // What the server said is kept for the signed-in person, so moving between online screens neither waits nor asks again.
  const user = auth.kind === "signed-in" ? (auth.name ?? "") : undefined;
  const cached = user !== undefined && namedUsers.get(remote) === user;
  const asking = !skipName && user !== undefined && !cached;
  const [answer, setAnswer] = useState<{ readonly user: string; readonly named: boolean } | undefined>(undefined);
  useEffect(() => {
    if (user === undefined) namedUsers.delete(remote);
  }, [remote, user]);
  useEffect(() => {
    if (!asking) return undefined;
    let here = true;
    void remote.client.online
      .profile()
      // A server that cannot be asked is not a reason to hold the player back: the screens say what is wrong.
      .then((reply) => !reply.ok || reply.value.name !== undefined)
      .catch(() => true)
      .then((named) => {
        if (named) namedUsers.set(remote, user);
        if (here) setAnswer({ named, user });
      });
    return () => {
      here = false;
    };
  }, [asking, remote, user]);
  const settled = answer !== undefined && answer.user === user ? answer.named : undefined;
  if (auth.kind === "signed-out")
    return (
      <SignIn auth={remote.auth} dev={remote.config.authDomain === undefined} gameId={gameId} joinCode={joinCode} />
    );
  if (asking && settled === undefined) {
    return (
      <main aria-busy="true" className="screen card-screen online-screen">
        <p className="screen-copy" role="status">
          <LoadingText text={t("online.loading.screen")} />
        </p>
      </main>
    );
  }
  if (asking && settled === false) {
    return (
      <NameScreen
        onSaved={() => {
          namedUsers.set(remote, user);
          setAnswer({ named: true, user });
        }}
        remote={remote}
      />
    );
  }
  return <>{children(remote, auth.name)}</>;
}
