import { type JSX, Suspense } from "react";
import { useNavigate } from "react-router";
import { MapControlsHelp } from "../components/MapControlsHelp";
import { SoundControls } from "../components/SoundControls";
import { DisplaySettings } from "./shell/DisplaySettings";
import { useAppDispatch, useAppSelector, useSession } from "../hooks";
import { gated } from "../components/GameLoading";
import { resetSound, selectSavingData } from "../state/audioSlice";
import { paths, routeForSession } from "../state/routing";
import "../i18n/en/home";
import { useT } from "../i18n/useT";

// The sources come with the game; where it cannot load the page is whole without them, and the next visit tries again.
const ScenarioSources = gated(() => import("./shell/ScenarioSources"), { quiet: true });

export function SettingsScreen(): JSX.Element {
  const t = useT();
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const savingData = useAppSelector(selectSavingData);
  const session = useSession();

  return (
    <main className="screen card-screen" aria-labelledby="settings-title">
      <p className="screen-kicker">{t("home.settingsScreen.kicker")}</p>
      <h1 id="settings-title">{t("home.settings")}</h1>
      <p className="screen-copy">{t("home.settingsScreen.copy")}</p>
      <section className="settings-section">
        <DisplaySettings />
      </section>
      <section className="settings-section" aria-labelledby="sound-title">
        <h2 id="sound-title">{t("home.settingsScreen.sound")}</h2>
        <SoundControls />
        {savingData ? <p>{t("home.settingsScreen.savingData")}</p> : null}
        <button className="secondary-button" onClick={() => { dispatch(resetSound()); }} type="button">{t("home.settingsScreen.resetSound")}</button>
      </section>
      <section className="settings-section" aria-labelledby="map-controls-title">
        <h2 id="map-controls-title">{t("home.settingsScreen.mapControls")}</h2>
        <MapControlsHelp />
      </section>
      <div className="screen-actions">
        <button className="secondary-button" onClick={() => { void navigate(routeForSession(session)); }} type="button">{t("home.back")}</button>
        <button className="secondary-button" onClick={() => { void navigate(paths.credits, { state: paths.settings }); }} type="button">{t("home.credits")}</button>
      </div>
      {/* After the buttons, so the sources joining when the game has loaded move nothing above them. */}
      <Suspense fallback={null}><ScenarioSources /></Suspense>
    </main>
  );
}
