import { type JSX, useId } from "react";
import { useAppDispatch, useAppSelector } from "../../hooks";
import { chooseTimer, timerChoices } from "../../state/timerSlice";
import "../../i18n/en/app";
import { useT } from "../../i18n/useT";

const label = (minutes: number): string => (minutes === 0 ? "Off" : minutes >= 60 ? `${String(minutes / 60)} h` : `${String(minutes)} min`);

/**
 * T5 (Q-TIMER-1, Q-UX-11): the setup screen's turn timer for a game on this device: Off, 1, 5 or 10 minutes.
 * Online games choose their own time in New game.
 */
export function TimerChoice(): JSX.Element {
  const t = useT();
  const dispatch = useAppDispatch();
  const minutes = useAppSelector((state) => state.timer.minutes);
  const name = useId();
  const hintId = useId();
  return (
    <fieldset aria-describedby={hintId} className="timer-choice">
      <legend>{t("app.timer.legend")}</legend>
      <div className="timer-options">
        {timerChoices.map((choice) => (
          <label className="timer-option" key={choice}>
            <input checked={minutes === choice} name={name} onChange={() => dispatch(chooseTimer(choice))} type="radio" value={choice} />
            <span>{label(choice)}</span>
          </label>
        ))}
      </div>
      <p className="timer-hint" id={hintId}>
        {t("app.timer.hint")}
      </p>
    </fieldset>
  );
}
