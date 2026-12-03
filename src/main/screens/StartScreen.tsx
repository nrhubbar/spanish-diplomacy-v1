import type { JSX } from "react";
import { useNavigate } from "react-router";
import { useAppDispatch } from "../hooks";
import { openSetup } from "../state/gameSlice";
import { paths } from "../state/routing";
import "../i18n/en/app";
import { useT } from "../i18n/useT";

export function StartScreen(): JSX.Element {
  const t = useT();
  const dispatch = useAppDispatch();
  const navigate = useNavigate();

  return (
    <main className="screen card-screen" aria-labelledby="start-title">
      <p className="screen-kicker">{t("app.start.kicker")}</p>
      <h1 id="start-title">{t("app.start.title")}</h1>
      <p className="screen-copy">{t("app.start.copy")}</p>
      <div className="screen-actions">
        <button onClick={() => { dispatch(openSetup()); }} type="button">{t("app.start.create")}</button>
        <button className="secondary-button" onClick={() => { void navigate(paths.settings); }} type="button">{t("app.settings")}</button>
        <button className="secondary-button" onClick={() => { void navigate(paths.credits); }} type="button">{t("app.credits")}</button>
      </div>
    </main>
  );
}
