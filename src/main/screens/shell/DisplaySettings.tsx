import { type JSX, useId } from "react";
import { useAppDispatch, useAppSelector } from "../../hooks";
import "../../i18n/en/shell";
import { useT } from "../../i18n/useT";
import {
  displaySizes,
  selectDisplaySize,
  selectReviewOrders,
  setDisplaySize,
  setReviewOrders
} from "../../state/displaySlice";

/**
 * Text and buttons, Standard or Large: one choice for both, applied at once. Then whether
 * End turn opens the Orders list to review before sending (on by default).
 */
export function DisplaySettings(): JSX.Element {
  const dispatch = useAppDispatch();
  const t = useT();
  const size = useAppSelector(selectDisplaySize);
  const review = useAppSelector(selectReviewOrders);
  const name = useId();
  const labels = { large: t("shell.settings.large"), standard: t("shell.settings.standard") } as const;
  return (
    <>
      <fieldset className="choice-rows">
        <legend>{t("shell.settings.size")}</legend>
        {displaySizes.map((option) => (
          <label className="choice-row" key={option}>
            <input
              checked={size === option}
              name={name}
              onChange={() => dispatch(setDisplaySize(option))}
              type="radio"
              value={option}
            />
            {labels[option]}
          </label>
        ))}
      </fieldset>
      <fieldset className="choice-rows">
        <legend>{t("shell.settings.turn")}</legend>
        <label className="choice-row">
          <input checked={review} onChange={() => dispatch(setReviewOrders(!review))} type="checkbox" />
          {t("shell.settings.reviewOrders")}
        </label>
        <p className="pane-hint">{t(review ? "shell.settings.reviewOn" : "shell.settings.reviewOff")}</p>
      </fieldset>
    </>
  );
}
