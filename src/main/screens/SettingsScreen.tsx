import type { JSX } from "react";
import { useNavigate } from "react-router";
import { MapControlsHelp } from "../components/MapControlsHelp";
import { SoundControls } from "../components/SoundControls";
import { DisplaySettings } from "./shell/DisplaySettings";
import { useAppDispatch, useAppSelector, useRegistry, useSession } from "../hooks";
import { resetSound, selectSavingData } from "../state/audioSlice";
import { paths, routeForSession } from "../state/routing";
import "../i18n/en/app";
import { useT } from "../i18n/useT";

export function SettingsScreen(): JSX.Element {
  const t = useT();
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const registry = useRegistry();
  const savingData = useAppSelector(selectSavingData);
  const session = useSession();

  return (
    <main className="screen card-screen" aria-labelledby="settings-title">
      <p className="screen-kicker">{t("app.settingsScreen.kicker")}</p>
      <h1 id="settings-title">{t("app.settings")}</h1>
      <p className="screen-copy">{t("app.settingsScreen.copy")}</p>
      <section className="settings-section">
        <DisplaySettings />
      </section>
      <section className="settings-section" aria-labelledby="sound-title">
        <h2 id="sound-title">{t("app.settingsScreen.sound")}</h2>
        <SoundControls />
        {savingData ? <p>{t("app.settingsScreen.savingData")}</p> : null}
        <button className="secondary-button" onClick={() => { dispatch(resetSound()); }} type="button">{t("app.settingsScreen.resetSound")}</button>
      </section>
      <section className="settings-section" aria-labelledby="map-controls-title">
        <h2 id="map-controls-title">{t("app.settingsScreen.mapControls")}</h2>
        <MapControlsHelp />
      </section>
      {registry.list().map((summary) => (
        <section className="settings-section" aria-label={t("app.settingsScreen.sources", { scenario: summary.name })} key={summary.id}>
          <h2>{t("app.settingsScreen.mapSources", { scenario: summary.name })}</h2>
          <ul className="plain-list">
            {registry.require(summary.id).map.attribution.map((entry) => (
              <li key={entry.text}>
                {entry.text}
                {entry.url === undefined ? null : <> <a href={entry.url} rel="noreferrer" target="_blank">{t("app.settingsScreen.source")}</a></>}
              </li>
            ))}
          </ul>
        </section>
      ))}
      <div className="screen-actions">
        <button className="secondary-button" onClick={() => { void navigate(routeForSession(session)); }} type="button">{t("app.back")}</button>
        <button className="secondary-button" onClick={() => { void navigate(paths.credits, { state: paths.settings }); }} type="button">{t("app.credits")}</button>
      </div>
    </main>
  );
}
