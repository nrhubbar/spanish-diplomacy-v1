import type { JSX } from "react";
import { useAppDispatch, useAppSelector } from "../../hooks";
import "../../i18n/en/orders";
import "../../i18n/en/shell";
import { useT } from "../../i18n/useT";
import { selectReviewOrders } from "../../state/displaySlice";
import { endTurn } from "../../state/gameActions";
import { ShellIcon } from "./ShellIcon";

/**
 * End turn, with an hourglass. With "Review orders before sending" on (the default)
 * it opens the Orders list, whose last button, Send orders, ends the turn; off, it sends the
 * orders at once. No warning dialog either way.
 */
export function EndTurnButton({
  onPress,
  pressed,
  sent = false
}: {
  readonly onPress: () => void;
  readonly pressed: boolean;
  readonly sent?: boolean;
}): JSX.Element {
  const t = useT();
  const dispatch = useAppDispatch();
  const review = useAppSelector(selectReviewOrders);
  return (
    <button
      aria-pressed={review || sent ? pressed : undefined}
      className="end-turn-button"
      data-sent={sent ? true : undefined}
      onClick={() => {
        if (review || sent) onPress();
        else dispatch(endTurn());
      }}
      type="button"
    >
      <ShellIcon name={sent ? "check" : "hourglass"} />
      {sent ? t("orders.sentTitle") : t("shell.bar.endTurn")}
    </button>
  );
}
