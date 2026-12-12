import { type SyntheticEvent, type JSX, useId, useState } from "react";
import { BackButton } from "../../components/BackButton";
import { ExperimentalTag, ScenarioOptions } from "../../components/ScenarioOptions";
import { useNavigate } from "react-router";
import type { ScenarioId } from "../../engine/types";
import { onlineTimerMinutes } from "../../game/clock";
import { useRegistry } from "../../hooks";
import type { Remote } from "../../remote";
import { onlinePaths } from "../../state/routing";
import { record } from "../../telemetry";
import "../../i18n/en/online";
import { useT } from "../../i18n/useT";
import { Progress, useHeadingFocus } from "./common";
import { useRemoteAction } from "./remoteAction";
import { timerWords } from "../../presentation/screens/online/time";

/** New game: the scenario, your side, how long each turn lasts; Create makes the lobby. */
export function NewGame({ remote }: { readonly remote: Remote }): JSX.Element {
  const t = useT();
  const navigate = useNavigate();
  const registry = useRegistry();
  const heading = useHeadingFocus();
  const doing = useRemoteAction();
  const group = useId();
  const scenarios = registry.list().filter((summary) => summary.listed);
  const [scenarioId, setScenarioId] = useState<ScenarioId | undefined>(scenarios[0]?.id);
  const [factionId, setFactionId] = useState<string | undefined>(undefined);
  const [minutes, setMinutes] = useState<number>(0);
  const scenario = scenarioId === undefined ? undefined : registry.require(scenarioId).scenario;
  const side = scenario?.factions.find((faction) => faction.id === factionId)?.id ?? scenario?.factions[0]?.id;

  const create = (event: SyntheticEvent): void => {
    event.preventDefault();
    if (scenario === undefined || side === undefined) return;
    // The server answers at once and sets the game up after; `create` resolves once it is ready (or could not be set up), and only then does this move on.
    // LoadingText: swap this plain sentence for <LoadingText> (online.new.creating) when components/LoadingText.tsx lands.
    void doing
      .run(t("online.new.creating"), () =>
        remote.client.online.create({ factionId: side, scenarioId: scenario.id, timerMinutes: minutes })
      )
      .then((game) => {
        if (game !== undefined) record("game-created", { players: 1, scenario: game.scenarioId });
        if (game !== undefined) void navigate(onlinePaths.game(game.gameId), { replace: true });
      });
  };

  return (
    <main aria-labelledby="online-new-title" className="screen card-screen online-screen">
      <h1 id="online-new-title" ref={heading} tabIndex={-1}>
        {t("online.new.title")}
      </h1>
      <form className="online-form" onSubmit={create}>
        {scenarios.length > 1 ? (
          <label className="online-field">
            {t("online.new.scenario")}
            <select
              onChange={(event) => {
                setScenarioId(event.target.value as ScenarioId);
                setFactionId(undefined);
              }}
              value={scenarioId}
            >
              <ScenarioOptions scenarios={scenarios} />
            </select>
            <ExperimentalTag summary={scenarios.find((summary) => summary.id === scenarioId)} />
          </label>
        ) : null}
        <label className="online-field">
          {t("online.new.side")}
          <select
            onChange={(event) => {
              setFactionId(event.target.value);
            }}
            value={side}
          >
            {scenario?.factions.map((faction) => (
              <option key={faction.id} value={faction.id}>
                {faction.name}
              </option>
            ))}
          </select>
        </label>
        <fieldset className="timer-choice online-timer">
          <legend>{t("online.new.timer")}</legend>
          <div className="timer-options">
            {onlineTimerMinutes.map((choice) => (
              <label className="timer-option" key={choice}>
                <input
                  checked={minutes === choice}
                  name={group}
                  onChange={() => {
                    setMinutes(choice);
                  }}
                  type="radio"
                  value={choice}
                />
                <span>{timerWords(choice)}</span>
              </label>
            ))}
          </div>
          <p className="timer-hint">{t("online.new.timerHint")}</p>
        </fieldset>
        <Progress busy={doing.busy} problem={doing.problem} />
        <div className="screen-actions">
          <button
            aria-disabled={doing.busy !== undefined}
            disabled={doing.busy !== undefined || side === undefined}
            type="submit"
          >
            {t("online.new.create")}
          </button>
          <BackButton to={onlinePaths.games} />
        </div>
      </form>
    </main>
  );
}
