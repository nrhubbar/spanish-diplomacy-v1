import { type JSX, useEffect, useId, useRef } from "react";
import type { Breach, FactionId, GameState, Scenario } from "../../engine/types";
import { useT } from "../../i18n/useT";
import "../../i18n/en/diplomacyScreen";
import { rulesOf } from "../../presentation/screens/diplomacy/model";
import { IconWord } from "./parts";
import { breachWhat, sideNames } from "../../presentation/screens/diplomacy/words";

/**
 * The calm warning before a promise is broken: whom, how, what it costs in trust, and a plain
 * choice. Shown before the order is added or the notice sent; once confirmed it never asks again.
 * It takes the keyboard, and gives it back where it was when it goes.
 */
interface Props {
  readonly breaches: readonly Breach[];
  readonly confirm: string;
  readonly onCancel: () => void;
  readonly onGive: () => void;
  readonly scenario: Scenario;
  readonly state: GameState;
}

export function BreachNote({ breaches, confirm, onCancel, onGive, scenario, state }: Props): JSX.Element {
  const t = useT();
  const id = useId();
  const cancel = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const before = document.activeElement instanceof HTMLElement ? document.activeElement : undefined;
    cancel.current?.focus();
    return () => {
      if (before?.isConnected === true) before.focus();
    };
  }, []);
  const against = [...new Set(breaches.flatMap((breach) => breach.against))] as readonly FactionId[];
  const what = [...new Set(breaches.map((breach) => breachWhat(state, breach)))].join("; ");
  const rules = rulesOf(scenario).trust.broke;
  return (
    <section aria-describedby={`${id}-line`} aria-labelledby={`${id}-title`} className="dip-breach" role="alertdialog">
      <h3 id={`${id}-title`}>{t("diplomacyScreen.breachTitle")}</h3>
      <p id={`${id}-line`}>{t("diplomacyScreen.breachLine", { names: sideNames(scenario, against), what })}</p>
      <p>
        {t("diplomacyScreen.breachTrust", {
          othersPoints: rules.others,
          victim: against.length === 1 ? sideNames(scenario, against) : t("diplomacyScreen.breachVictims"),
          victimPoints: rules.victim
        })}
      </p>
      <p className="dip-breach-ask">{t("diplomacyScreen.breachAsk")}</p>
      <div className="dip-actions">
        <button className="dip-button" onClick={onCancel} ref={cancel} type="button">
          {t("diplomacyScreen.breachCancel")}
        </button>
        <button className="dip-button" data-quiet onClick={onGive} type="button">
          <IconWord icon="check" word={confirm} />
        </button>
      </div>
    </section>
  );
}
