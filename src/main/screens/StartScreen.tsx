import { type JSX, lazy, Suspense, useEffect } from "react";
import { useNavigate } from "react-router";
import type { ScenarioId } from "../engine/types";
import { GameLoadNote } from "../components/GameLoading";
import { LucideIcon } from "../components/icons/lucide";
import { MenuButton, useClick } from "../components/MenuButton";
import { usePointerKind } from "../components/usePointerKind";
import { useAppDispatch, useAppSelector } from "../hooks";
import { useGameStarter } from "../runtime/seam";
import { APP_IDENTITY } from "../pwa/identity";
import { InstallButton } from "../pwa/InstallButton";
import { selectSoundLevels, setMuted } from "../state/audioSlice";
import { chooseScenario, openSetup, startGame } from "../state/gameActions";
import { paths } from "../state/routing";
import { tutorialScenarioId } from "../tutorial/eligibility";
import { tutorialWanted } from "../state/tutorialSlice";
import { useOnline } from "./online/OnlineContext";
import "../i18n/en/home";
import { useT } from "../i18n/useT";

const PlayOnline = lazy(() => import("./online/PlayOnline"));

export function StartScreen(): JSX.Element {
  const t = useT();
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const game = useGameStarter();
  const pointer = usePointerKind();
  const click = useClick();
  const musicMuted = useAppSelector(selectSoundLevels).music.muted;
  const { configured, release } = useOnline();

  // Back at the start: the in-process host is the store's again.
  useEffect(() => {
    release();
  }, [release]);

  return (
    <main
      className="screen card-screen start-screen"
      aria-labelledby="start-title"
      onFocusCapture={game.prime}
      onPointerDownCapture={game.prime}
    >
      <button
        aria-label={musicMuted ? t("home.menu.unmuteMusic") : t("home.menu.muteMusic")}
        className="menu-sound secondary-button"
        onClick={() => {
          click();
          dispatch(setMuted({ channel: "music", muted: !musicMuted }));
        }}
        type="button"
      >
        <LucideIcon name={musicMuted ? "volume-x" : "volume-2"} />
      </button>
      <p className="screen-kicker">{t("home.start.kicker")}</p>
      <h1 id="start-title">{APP_IDENTITY.name}</h1>
      <div className="screen-actions">
        <MenuButton
          busy={game.loading}
          icon={pointer === "touch" ? "smartphone" : "monitor"}
          label={t("home.menu.local")}
          onPress={() => {
            game.start(() => {
              dispatch(openSetup());
            });
          }}
          tone="main"
        />
        {configured ? (
          <Suspense fallback={null}>
            <PlayOnline />
          </Suspense>
        ) : null}
        <MenuButton
          busy={game.loading}
          icon="graduation-cap"
          label={t("home.menu.tutorial")}
          onPress={() => {
            // The tutorial is a game of its own, started here with the setup's own choices.
            game.start(() => {
              dispatch(tutorialWanted());
              dispatch(openSetup());
              dispatch(chooseScenario(tutorialScenarioId as ScenarioId));
              dispatch(startGame());
            });
          }}
        />
        <MenuButton
          icon="settings"
          label={t("home.settings")}
          onPress={() => {
            void navigate(paths.settings);
          }}
        />
        <MenuButton
          icon="scroll-text"
          label={t("home.credits")}
          onPress={() => {
            void navigate(paths.credits);
          }}
        />
        <InstallButton icon={<LucideIcon name="download" />} onClick={click} variant="start" />
      </div>
      <GameLoadNote failed={game.failed} loading={game.loading} onRetry={game.retry} reload={game.reload} />
    </main>
  );
}
