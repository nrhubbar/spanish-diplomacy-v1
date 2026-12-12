import { type SyntheticEvent, type JSX, useState } from "react";
import { BackButton } from "../../components/BackButton";
import type { AuthPort } from "../../remote/auth";
import { paths } from "../../state/routing";
import "../../i18n/en/online";
import { useT } from "../../i18n/useT";
import { useHeadingFocus } from "./common";
import { keepGameId, keepJoinCode } from "./joinLink";
import { LucideIcon } from "../../components/icons/lucide";

interface SignInProps {
  readonly auth: AuthPort;
  /** The sign-in is the local API's: a name instead of Google. */
  readonly dev: boolean;
  /** A code the player came with: remembered across Google's page, and said here. */
  readonly joinCode?: string | undefined;
  /** A game the player was on the way to (a tapped notification): remembered across Google's page. */
  readonly gameId?: string | undefined;
  /** The address Google sent the player back to, when it says the account was turned away. */
  readonly search?: string;
}

/** Google turns an account away with `?error=` in the address it returns to. */
const turnedAway = (search: string): boolean => new URLSearchParams(search).has("error");

/** One screen to sign in: Google's button (a name field with the local API). */
export function SignIn({ auth, dev, gameId, joinCode, search = window.location.search }: SignInProps): JSX.Element {
  const t = useT();
  const heading = useHeadingFocus();
  const [name, setName] = useState("");
  const [working, setWorking] = useState(false);
  const [refused] = useState(() => turnedAway(search));

  const google = (): void => {
    if (joinCode !== undefined) keepJoinCode(joinCode);
    if (gameId !== undefined) keepGameId(gameId);
    setWorking(true);
    auth.signIn().catch(() => {
      setWorking(false);
    });
  };
  const named = (event: SyntheticEvent): void => {
    event.preventDefault();
    if (name.trim() !== "") void auth.signIn(name.trim());
  };

  return (
    <main aria-labelledby="online-signin-title" className="screen card-screen online-screen">
      <h1 id="online-signin-title" ref={heading} tabIndex={-1}>
        {t("online.signIn.title")}
      </h1>
      <p className="screen-copy">{t("online.signIn.copy")}</p>
      {joinCode === undefined ? null : <p className="screen-copy">{t("online.signIn.joinNote", { code: joinCode })}</p>}
      {refused ? (
        <p className="inline-feedback" role="alert">
          {t("online.signIn.refused")}
        </p>
      ) : null}
      {dev ? (
        <form className="screen-actions" onSubmit={named}>
          <label className="online-field">
            {t("online.signIn.nameLabel")}
            <input
              autoComplete="nickname"
              maxLength={40}
              onChange={(event) => {
                setName(event.target.value);
              }}
              type="text"
              value={name}
            />
            <span className="pane-hint">{t("online.signIn.nameHint")}</span>
          </label>
          <button className="with-icon" disabled={name.trim() === ""} type="submit">
            <LucideIcon name="log-in" />
            {t("online.signIn.dev")}
          </button>
          <BackButton to={paths.home} />
        </form>
      ) : (
        <div className="screen-actions">
          <button
            {...(working ? {} : { "aria-label": t("online.signIn.googleLabel") })}
            className="with-icon"
            disabled={working}
            onClick={google}
            type="button"
          >
            <LucideIcon name="log-in" />
            {working ? t("online.signIn.working") : t("online.signIn.google")}
          </button>
          <BackButton to={paths.home} />
        </div>
      )}
    </main>
  );
}
