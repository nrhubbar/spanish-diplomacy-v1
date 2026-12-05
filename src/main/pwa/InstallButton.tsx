import { type JSX, useState } from "react";
import "../i18n/en/pwa";
import { useT } from "../i18n/useT";
import { record } from "../telemetry";
import { promptInstall } from "./installStore";
import { IosInstallSheet } from "./IosInstallSheet";
import { useInstallState } from "./useInstall";

/** A download tray: an arrow into a tray, in the shell icons' style. */
function InstallIcon(): JSX.Element {
  return (
    <svg aria-hidden="true" className="shell-icon" focusable="false" viewBox="0 0 24 24">
      <path d="M12 3v12M7 10l5 5 5-5M4 20h16" />
    </svg>
  );
}

/**
 * The Install button, full width like its neighbours: on the Start screen (`start`, a secondary
 * button) and in Menu (`row`, an action row). Where the browser has a prompt it shows it; on
 * iPhone and iPad it opens the two steps. Installed, or where the platform can't install, it is absent.
 */
export function InstallButton({ variant }: { readonly variant: "row" | "start" }): JSX.Element | null {
  const t = useT();
  const state = useInstallState();
  const [sheet, setSheet] = useState(false);
  if (state === "unavailable" || state === "installed") return null;
  const press = (): void => {
    record("install-tapped");
    if (state === "promptable") void promptInstall();
    else setSheet(true);
  };
  return (
    <>
      <button className={variant === "row" ? "action-row" : "secondary-button"} onClick={press} type="button">
        <InstallIcon />{t("pwa.install")}
      </button>
      <IosInstallSheet onClose={() => { setSheet(false); }} open={sheet} />
    </>
  );
}
