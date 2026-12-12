import type { JSX } from "react";
import { requireFaction } from "../engine/lookup";
import { useAppDispatch, useRegistry, useSessionIn } from "../hooks";
import { turnLabel } from "../presentation/turn/calendar";
import { beginPlanning } from "../state/gameActions";
import "../i18n/en/app";
import { useT } from "../i18n/useT";
import { LucideIcon } from "../components/icons/lucide";

/** Private handoff between people sharing the device. Shows no orders. */
export function HandoffScreen(): JSX.Element {
  const t = useT();
  const dispatch = useAppDispatch();
  const registry = useRegistry();
  const session = useSessionIn("handoff");
  const { scenario } = registry.require(session.game.scenarioId);
  const next = requireFaction(scenario, session.factionId);
  const from = session.fromFactionId === undefined ? undefined : requireFaction(scenario, session.fromFactionId);

  return (
    <main className="screen card-screen handoff-screen" aria-labelledby="handoff-title">
      <p className="screen-kicker">{turnLabel(scenario, session.game.state.turnNumber)}</p>
      <h1 id="handoff-title">{t("app.handoff.title", { side: next.name })}</h1>
      <p className="screen-copy">
        {from === undefined
          ? t("app.handoff.first", { side: next.name })
          : t("app.handoff.next", { from: from.name, side: next.name })}
      </p>
      <div className="screen-actions">
        <button
          className="with-icon"
          onClick={() => {
            dispatch(beginPlanning());
          }}
          type="button"
        >
          <LucideIcon name="play" />
          {t("app.handoff.continue")}
        </button>
      </div>
    </main>
  );
}
