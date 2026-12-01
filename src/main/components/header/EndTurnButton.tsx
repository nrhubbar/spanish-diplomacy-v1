import type { JSX } from "react";
import "../../i18n/en/shell";
import { useT } from "../../i18n/useT";
import { ShellIcon } from "./ShellIcon";

/**
 * U-17, U-18: End turn, with an hourglass. It opens the Orders list, whose last button, Send
 * orders, ends the turn; no warning dialog.
 */
export function EndTurnButton({ onPress, pressed }: { readonly onPress: () => void; readonly pressed: boolean }): JSX.Element {
  const t = useT();
  return (
    <button aria-pressed={pressed} className="end-turn-button" onClick={onPress} type="button">
      <ShellIcon name="hourglass" />
      {t("shell.bar.endTurn")}
    </button>
  );
}
