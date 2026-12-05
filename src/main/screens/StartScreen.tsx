import { type JSX, lazy, Suspense, useEffect } from "react";
import { useNavigate } from "react-router";
import type { ScenarioId } from "../engine/types";
import { GameLoadNote } from "../components/GameLoading";
import { useAppDispatch } from "../hooks";
import { useGameStarter } from "../runtime/seam";
import { APP_IDENTITY } from "../pwa/identity";
import { InstallButton } from "../pwa/InstallButton";
import { chooseScenario, openSetup, startGame } from "../state/gameActions";
import { paths } from "../state/routing";
import { tutorialScenarioId } from "../tutorial/eligibility";
import { deviceStorage, remembered } from "../tutorial/memory";
import { tutorialWanted } from "../tutorial/slice";
import { useOnline } from "./online/OnlineContext";
import "../i18n/en/home";
import { useT } from "../i18n/useT";

const PlayOnline = lazy(() => import("./online/PlayOnline"));

export function StartScreen(): JSX.Element {
  const t = useT();
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const game = useGameStarter();
  // The guided first turn is offered until it has been finished or skipped on this device; until then it is the main button.
  const guideOffered = remembered(deviceStorage()) === undefined;
  const showMe = (
    <button
      aria-busy={game.loading}
      onClick={() => {
        // The guide runs on the real Spain game, started here with the setup's own choices.
        game.start(() => {
          dispatch(tutorialWanted());
          dispatch(openSetup());
          dispatch(chooseScenario(tutorialScenarioId as ScenarioId));
          dispatch(startGame());
        });
      }}
      type="button"
    >{t("home.start.guide")}</button>
  );
  const { configured, release } = useOnline();

  // Back at the start: the in-process host is the store's again.
  useEffect(() => { release(); }, [release]);

  return (
    <main className="screen card-screen start-screen" aria-labelledby="start-title" onFocusCapture={game.prime} onPointerDownCapture={game.prime}>
      <p className="screen-kicker">{t("home.start.kicker")}</p>
      <h1 id="start-title">{APP_IDENTITY.name}</h1>
      <p className="screen-copy">{t("home.start.copy")}</p>
      <div className="screen-actions">
        {guideOffered ? showMe : null}
        <button aria-busy={game.loading} className={guideOffered ? "secondary-button" : undefined} onClick={() => { game.start(() => { dispatch(openSetup()); }); }} type="button">{t("home.start.create")}</button>
        {configured ? <Suspense fallback={null}><PlayOnline /></Suspense> : null}
        <InstallButton variant="start" />
        <button className="secondary-button" onClick={() => { void navigate(paths.settings); }} type="button">{t("home.settings")}</button>
        <button className="secondary-button" onClick={() => { void navigate(paths.credits); }} type="button">{t("home.credits")}</button>
      </div>
      <GameLoadNote failed={game.failed} loading={game.loading} onRetry={game.retry} reload={game.reload} />
    </main>
  );
}
