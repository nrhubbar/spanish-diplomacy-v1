import type { JSX } from "react";
import { BackButton } from "../components/BackButton";
import { MapControlsHelp } from "../components/MapControlsHelp";
import { SoundControls } from "../components/SoundControls";
import { DisplaySettings } from "./shell/DisplaySettings";
import { useAppDispatch, useAppSelector, useSession } from "../hooks";
import { LucideIcon } from "../components/icons/lucide";
import { resetSound, selectSavingData } from "../state/audioSlice";
import { routeForSession } from "../state/routing";
import "../i18n/en/home";
import { useT } from "../i18n/useT";

export function SettingsScreen(): JSX.Element {
  const t = useT();
  const dispatch = useAppDispatch();
  const savingData = useAppSelector(selectSavingData);
  const session = useSession();

  return (
    <main className="screen card-screen" aria-labelledby="settings-title">
      <BackButton to={routeForSession(session)} top />
      <p className="screen-kicker">{t("home.settingsScreen.kicker")}</p>
      <h1 id="settings-title">
        <LucideIcon name="settings" />
        {t("home.settings")}
      </h1>
      <p className="screen-copy">{t("home.settingsScreen.copy")}</p>
      <section className="settings-section">
        <DisplaySettings />
      </section>
      <section className="settings-section" aria-labelledby="sound-title">
        <h2 id="sound-title">{t("home.settingsScreen.sound")}</h2>
        <SoundControls />
        {savingData ? <p>{t("home.settingsScreen.savingData")}</p> : null}
        <button
          className="secondary-button"
          onClick={() => {
            dispatch(resetSound());
          }}
          type="button"
        >
          {t("home.settingsScreen.resetSound")}
        </button>
      </section>
      <section className="settings-section" aria-labelledby="map-controls-title">
        <h2 id="map-controls-title">{t("home.settingsScreen.mapControls")}</h2>
        <MapControlsHelp />
      </section>
    </main>
  );
}
