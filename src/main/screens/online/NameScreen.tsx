import { type JSX, type SyntheticEvent, useEffect, useState } from "react";
import { BackButton } from "../../components/BackButton";
import { LoadingText } from "../../components/LoadingText";
import { LucideIcon } from "../../components/icons/lucide";
import { cleanName, nameLimits } from "../../game/names";
import "../../i18n/en/online";
import { useT } from "../../i18n/useT";
import type { Remote } from "../../remote";
import { paths } from "../../state/routing";
import { Progress, useHeadingFocus } from "./common";
import { useRemoteAction } from "./remoteAction";

interface NameScreenProps {
  /** The name the player has now, to change it; absent the first time. */
  readonly current?: string | undefined;
  /** Where Back goes. Absent: Home. */
  readonly backTo?: string;
  readonly onSaved: (name: string) => void;
  readonly remote: Remote;
}

/** Asks for the name other players see: the first time someone plays online, and from Settings to change it. */
export function NameScreen({ backTo = paths.home, current, onSaved, remote }: NameScreenProps): JSX.Element {
  const t = useT();
  const heading = useHeadingFocus();
  const saving = useRemoteAction();
  const [typed, setTyped] = useState(current ?? "");
  const [misfit, setMisfit] = useState(false);
  const save = (event: SyntheticEvent): void => {
    event.preventDefault();
    const name = cleanName(typed);
    setMisfit(name === undefined);
    if (name === undefined) return;
    void saving
      .run(t("online.name.saving"), () => remote.client.online.setName(name))
      .then((saved) => {
        if (saved !== undefined) onSaved(saved);
      });
  };

  return (
    <main aria-labelledby="online-name-title" className="screen card-screen online-screen">
      <h1 id="online-name-title" ref={heading} tabIndex={-1}>
        {t("online.name.title")}
      </h1>
      <p className="screen-copy">{t("online.name.copy")}</p>
      <form className="screen-actions" onSubmit={save}>
        <label className="online-field">
          {t("online.name.label")}
          <input
            autoComplete="nickname"
            maxLength={nameLimits.max}
            onChange={(event) => {
              setTyped(event.target.value);
              setMisfit(false);
              saving.clear();
            }}
            type="text"
            value={typed}
          />
          <span className="pane-hint">{t("online.name.hint")}</span>
        </label>
        {misfit ? (
          <p className="inline-feedback" role="alert">
            {t("online.name.invalid")}
          </p>
        ) : null}
        <Progress busy={saving.busy} problem={saving.problem} />
        <button className="with-icon" disabled={saving.busy !== undefined} type="submit">
          <LucideIcon name="check" />
          {t("online.name.save")}
        </button>
        <BackButton to={backTo} />
      </form>
    </main>
  );
}

function Wait(): JSX.Element {
  const t = useT();
  return (
    <main aria-busy="true" className="screen card-screen online-screen">
      <p className="screen-copy" role="status">
        <LoadingText text={t("online.loading.screen")} />
      </p>
    </main>
  );
}

/** The route Settings links to: the name as it is now, to change. Back and Save both return to Settings. */
export function ChangeName({ onDone, remote }: { readonly onDone: () => void; readonly remote: Remote }): JSX.Element {
  // Undefined until the server has answered; the form opens with the name filled in.
  const [current, setCurrent] = useState<{ readonly name?: string } | undefined>(undefined);
  useEffect(() => {
    let here = true;
    void remote.client.online.profile().then((answer) => {
      if (here) setCurrent(answer.ok ? answer.value : {});
    });
    return () => {
      here = false;
    };
  }, [remote]);
  if (current === undefined) return <Wait />;
  return <NameScreen backTo={paths.settings} current={current.name} onSaved={onDone} remote={remote} />;
}
