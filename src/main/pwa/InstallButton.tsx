import { type JSX, type ReactNode, useState } from "react";
import "../i18n/en/pwa";
import { useT } from "../i18n/useT";
import { record } from "../telemetry";
import { promptInstall } from "./installStore";
import { IosInstallSheet } from "./IosInstallSheet";
import { useInstallState } from "./useInstall";

/**
 * The Install button, full width like its neighbours: on the Start screen (`start`, a secondary
 * button) and in Menu (`row`, an action row). Where the browser has a prompt it shows it; on
 * iPhone and iPad it opens the two steps. Installed, or where the platform can't install, it is absent.
 */
export function InstallButton({
  icon,
  onClick,
  variant
}: {
  /** The Start screen's icon (this layer draws none of its own there) and its click sound. */
  readonly icon?: ReactNode;
  readonly onClick?: () => void;
  readonly variant: "row" | "start";
}): JSX.Element | null {
  const t = useT();
  const state = useInstallState();
  const [sheet, setSheet] = useState(false);
  if (state === "unavailable" || state === "installed") return null;
  const press = (): void => {
    onClick?.();
    record("install-tapped");
    if (state === "promptable") void promptInstall();
    else setSheet(true);
  };
  return (
    <>
      {variant === "row" ? (
        <button className="action-row" onClick={press} type="button">
          <svg aria-hidden="true" className="shell-icon" focusable="false" viewBox="0 0 24 24">
            <path d="M12 3v12M7 10l5 5 5-5M4 20h16" />
          </svg>
          {t("pwa.install")}
        </button>
      ) : (
        <button className="menu-button secondary-button" onClick={press} type="button">
          {icon}
          <span>{t("pwa.installShort")}</span>
        </button>
      )}
      <IosInstallSheet
        onClose={() => {
          setSheet(false);
        }}
        open={sheet}
      />
    </>
  );
}
