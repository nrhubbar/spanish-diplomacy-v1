import type { JSX } from "react";
import { useAppDispatch, useAppSelector } from "../../hooks";
import "../../i18n/en/shell";
import { useT } from "../../i18n/useT";
import { selectReviewOrders } from "../../state/displaySlice";
import { endTurn } from "../../state/gameSlice";
import { ShellIcon } from "./ShellIcon";

/**
 * U-17, U-18: End turn, with an hourglass. With "Review orders before sending" on (the default)
 * it opens the Orders list, whose last button, Send orders, ends the turn; off, it sends the
 * orders at once. No warning dialog either way.
 */
export function EndTurnButton({ onPress, pressed }: { readonly onPress: () => void; readonly pressed: boolean }): JSX.Element {
  const t = useT();
  const dispatch = useAppDispatch();
  const review = useAppSelector(selectReviewOrders);
  return (
    <button
      aria-pressed={review ? pressed : undefined}
      className="end-turn-button"
      onClick={() => { if (review) onPress(); else dispatch(endTurn()); }}
      type="button"
    >
      <ShellIcon name="hourglass" />
      {t("shell.bar.endTurn")}
    </button>
  );
}
