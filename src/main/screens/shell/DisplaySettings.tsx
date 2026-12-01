import { type JSX, useId } from "react";
import { useAppDispatch, useAppSelector } from "../../hooks";
import "../../i18n/en/shell";
import { useT } from "../../i18n/useT";
import { displaySizes, selectDisplaySize, setDisplaySize } from "../../state/displaySlice";

/** U-4: Text and buttons, Standard or Large: one choice for both, applied at once. */
export function DisplaySettings(): JSX.Element {
  const dispatch = useAppDispatch();
  const t = useT();
  const size = useAppSelector(selectDisplaySize);
  const name = useId();
  const labels = { large: t("shell.settings.large"), standard: t("shell.settings.standard") } as const;
  return (
    <fieldset className="choice-rows">
      <legend>{t("shell.settings.size")}</legend>
      {displaySizes.map((option) => (
        <label className="choice-row" key={option}>
          <input checked={size === option} name={name} onChange={() => dispatch(setDisplaySize(option))} type="radio" value={option} />
          {labels[option]}
        </label>
      ))}
    </fieldset>
  );
}
