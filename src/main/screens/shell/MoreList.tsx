import { type JSX, type ReactNode, useState } from "react";
import { ShellIcon, type ShellIconName } from "../../components/header/ShellIcon";
import { useAppDispatch } from "../../hooks";
import { InstallButton } from "../../pwa/InstallButton";
import "../../i18n/en/shell";
import { useT } from "../../i18n/useT";
import { exitGame } from "../../state/gameActions";

/** A row of Menu: an icon, its word, and what it opens. */
export interface MoreRow {
  readonly icon: ShellIconName;
  readonly label: string;
  readonly onPress: () => void;
}

/**
 * Menu (what More was): one button per row, full width, icon then word: the screen's own
 * (Rules, Legend, Map layers, Settings, the Briefing), then Exit game, which asks first.
 */
export function MoreList({
  online,
  rows = []
}: {
  readonly online?: ReactNode;
  readonly rows?: readonly MoreRow[];
}): JSX.Element {
  const dispatch = useAppDispatch();
  const t = useT();
  const [confirming, setConfirming] = useState(false);
  if (confirming) {
    return (
      <div aria-label={t("shell.more.exitConfirm")} className="more-confirm action-rows" role="group">
        <p>{t("shell.more.exitConfirm")}</p>
        <button
          className="action-row"
          data-tone="danger"
          onClick={() => {
            dispatch(exitGame());
          }}
          type="button"
        >
          <ShellIcon name="door" />
          {t("shell.more.leave")}
        </button>
        <button
          autoFocus
          className="action-row"
          onClick={() => {
            setConfirming(false);
          }}
          type="button"
        >
          <ShellIcon name="back" />
          {t("shell.more.stay")}
        </button>
      </div>
    );
  }
  return (
    <ul className="more-list action-rows">
      {rows.map((row) => (
        <li key={row.label}>
          <button className="action-row" onClick={row.onPress} type="button">
            <ShellIcon name={row.icon} />
            {row.label}
          </button>
        </li>
      ))}
      {online === undefined ? null : <li>{online}</li>}
      <li>
        <InstallButton variant="row" />
      </li>
      <li>
        <button
          className="action-row"
          data-tone="danger"
          onClick={() => {
            setConfirming(true);
          }}
          type="button"
        >
          <ShellIcon name="door" />
          {t("shell.more.exit")}
        </button>
      </li>
    </ul>
  );
}
