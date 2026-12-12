import type { JSX } from "react";
import type { ActorKind } from "../engine/types";
import { useClick } from "../components/MenuButton";
import { TimerChoice } from "../components/timer/TimerChoice";
import { useAppDispatch, useRegistry, useSessionIn } from "../hooks";
import { feedbackText } from "../presentation/orders/feedback";
import { glyphs } from "../presentation/words/glyphs";
import { cssVariables } from "../components/style";
import { chooseScenario, returnHome, setActorKind, startGame } from "../state/gameActions";
import "../i18n/en/app";
import "../i18n/en/home";
import { useT } from "../i18n/useT";
import { LucideIcon } from "../components/icons/lucide";
import { ExperimentalTag, ScenarioOptions } from "../components/ScenarioOptions";

/** The setup screen's labels. */
const actorOptions: readonly { readonly disabled?: boolean; readonly label: string; readonly value: ActorKind }[] = [
  { label: "Local Player", value: "local-human" },
  { label: "Computer Player", value: "computer" }
];

export function SetupScreen(): JSX.Element {
  const t = useT();
  const dispatch = useAppDispatch();
  const click = useClick();
  const registry = useRegistry();
  const session = useSessionIn("setup");
  const { scenario } = registry.require(session.scenarioId);
  const scenarios = registry.list().filter((summary) => summary.listed);
  // The side the one player at this device plays; with several (or none), the campaign.
  const humans = scenario.factions.filter((faction) => session.assignments[faction.id] === "local-human");
  const [only] = humans;
  const startName =
    humans.length === 1 && only !== undefined ? t("app.setup.startAs", { side: only.name }) : t("app.setup.start");

  return (
    <main className="screen card-screen setup-screen" aria-labelledby="setup-title">
      <p className="screen-kicker">{t("app.setup.kicker", { dot: glyphs.dot, scenario: scenario.snapshotLabel })}</p>
      <h1 id="setup-title">{t("app.setup.title")}</h1>
      {/* Fixed while the game they describe is being set up. */}
      <fieldset className="setup-fields" disabled={session.starting === true}>
        {scenarios.length > 1 ? (
          <label className="scenario-picker">
            {t("app.setup.scenario")}
            <select
              onChange={(event) => {
                const chosen = scenarios.find((summary) => summary.id === event.target.value);
                if (chosen !== undefined) dispatch(chooseScenario(chosen.id));
              }}
              value={scenario.id}
            >
              <ScenarioOptions scenarios={scenarios} />
            </select>
            <ExperimentalTag summary={scenarios.find((summary) => summary.id === scenario.id)} />
          </label>
        ) : null}
        <TimerChoice />
        <p className="screen-copy">{t("app.setup.copy")}</p>
        <div className="faction-grid">
          {scenario.factions.map((faction) => (
            <article
              className="faction-card"
              key={faction.id}
              style={cssVariables({ "--faction-color": faction.color })}
            >
              <p className="faction-abbreviation">{faction.abbreviation}</p>
              <h2>{faction.name}</h2>
              <p>{faction.motivation}</p>
              <label htmlFor={`actor-${faction.id}`}>{t("app.setup.player")}</label>
              <select
                id={`actor-${faction.id}`}
                onChange={(event) => {
                  const option = actorOptions.find((candidate) => candidate.value === event.target.value);
                  if (option !== undefined) dispatch(setActorKind({ factionId: faction.id, kind: option.value }));
                }}
                value={session.assignments[faction.id]}
              >
                {actorOptions.map((option) => (
                  <option disabled={option.disabled} key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </article>
          ))}
        </div>
      </fieldset>
      {/* Back and Start stay on screen, however many sides the scenario has. */}
      <footer className="setup-bar">
        {session.feedback === undefined ? null : (
          <p className="inline-feedback" role="alert">
            {feedbackText(scenario, session.feedback)}
          </p>
        )}
        <div className="screen-actions">
          <button
            className="secondary-button"
            disabled={session.starting === true}
            onClick={() => {
              dispatch(returnHome());
            }}
            type="button"
          >
            {t("home.back")}
          </button>
          <button
            aria-label={session.starting === true ? t("app.setup.starting") : startName}
            className="with-icon"
            disabled={session.starting === true}
            onClick={() => {
              click();
              dispatch(startGame());
            }}
            type="button"
          >
            <LucideIcon name="play" />
            {session.starting === true ? t("app.setup.starting") : t("app.setup.start")}
          </button>
        </div>
      </footer>
    </main>
  );
}
