import { type JSX, useState } from "react";
import { ShellIcon, type ShellIconName } from "../../components/header/ShellIcon";
import { useAppDispatch } from "../../hooks";
import "../../i18n/en/shell";
import { useT } from "../../i18n/useT";
import { exitGame } from "../../state/gameSlice";

/** A row of More: an icon, its word, and what it opens. */
export interface MoreRow {
  readonly icon: ShellIconName;
  readonly label: string;
  readonly onPress: () => void;
}

/**
 * More (U-6): one list of same-sized rows, the screen's own (Rules, Legend, Map layers,
 * Settings, the Briefing), then Exit game, which asks first.
 */
export function MoreList({ rows = [] }: { readonly rows?: readonly MoreRow[] }): JSX.Element {
  const dispatch = useAppDispatch();
  const t = useT();
  const [confirming, setConfirming] = useState(false);
  if (confirming) {
    return (
      <div aria-label={t("shell.more.exitConfirm")} className="more-confirm" role="group">
        <p>{t("shell.more.exitConfirm")}</p>
        <button className="more-row" data-tone="danger" onClick={() => { dispatch(exitGame()); }} type="button">{t("shell.more.leave")}</button>
        <button autoFocus className="more-row" onClick={() => { setConfirming(false); }} type="button">{t("shell.more.stay")}</button>
      </div>
    );
  }
  return (
    <ul className="more-list plain-list">
      {rows.map((row) => (
        <li key={row.label}><button className="more-row" onClick={row.onPress} type="button"><ShellIcon name={row.icon} />{row.label}</button></li>
      ))}
      <li><button className="more-row" data-tone="danger" onClick={() => { setConfirming(true); }} type="button"><ShellIcon name="door" />{t("shell.more.exit")}</button></li>
    </ul>
  );
}
