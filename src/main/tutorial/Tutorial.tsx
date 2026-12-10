import { type JSX, useCallback, useEffect, useMemo, useState } from "react";
import type { FactionId, Scenario } from "../engine/types";
import type { GameView } from "../game/types";
import { useAppDispatch, useAppSelector } from "../hooks";
import "../i18n/en/tutorial";
import { useT } from "../i18n/useT";
import type { GuideView } from "../map/GuideRing";
import { courseOf } from "./course";
import { canGuide } from "./eligibility";
import { goalPlaces } from "./goal";
import { begin, finish, type Observation, read, skip, type StepView } from "./machine";
import { deviceStorage, remember } from "./memory";
import { tutorialSet } from "../state/tutorialSlice";
import { ElementPointer } from "./ElementPointer";

export interface TutorialProps {
  readonly factionId: FactionId;
  readonly game: GameView;
  /** Asks the map to ring a place with this line (the planning screen's map); undefined takes it away. */
  readonly onGuide?: (guide: GuideView | undefined) => void;
  readonly observation: Omit<Observation, "battleOpen">;
  readonly scenario: Scenario;
}

/** Whether a battle of the report is open, read from the report's own folds. */
function useBattleOpen(on: boolean): boolean {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!on) return undefined;
    const look = (): void => {
      setOpen(document.querySelector(".report-battle-list details[open]") !== null);
    };
    look();
    // A fold's toggle does not bubble, so it is caught on its way down.
    document.addEventListener("toggle", look, true);
    return () => {
      document.removeEventListener("toggle", look, true);
    };
  }, [on]);
  return open;
}

/**
 * The guided first turn, on screen: it reads what the player is doing against the pure machine
 * (`machine.ts`), keeps the run in the store, rings a place on the map or a control in a card,
 * and says the step in one line with a quiet Skip. Loaded only once the guide is wanted.
 */
export default function Tutorial({
  factionId,
  game,
  observation,
  onGuide,
  scenario
}: TutorialProps): JSX.Element | null {
  const t = useT();
  const dispatch = useAppDispatch();
  const wanted = useAppSelector((state) => state.tutorial.wanted);
  const run = useAppSelector((state) => state.tutorial.run);
  const allowed = canGuide(scenario, game);
  const { state } = game;
  // Asked for: begin on this game (over, on the turn now, keeping the lessons already seen), or turn the ask down when this game cannot have a guide.
  useEffect(() => {
    if (!wanted) return;
    dispatch(
      allowed
        ? tutorialSet({
            run: {
              ...begin(game.gameId, state.turnNumber),
              finished: run?.gameId === game.gameId ? run.finished : []
            },
            wanted: false
          })
        : tutorialSet(run === undefined ? { wanted: false } : { run, wanted: false })
    );
  }, [allowed, dispatch, game.gameId, run, state.turnNumber, wanted]);
  const mine = run?.gameId === game.gameId && allowed ? run : undefined;
  const goal = useMemo(() => goalPlaces(scenario, factionId), [factionId, scenario]);
  const course = useMemo(
    () => courseOf(scenario, state, factionId, goal.territories),
    [factionId, goal, scenario, state]
  );
  const battleOpen = useBattleOpen(observation.scene === "results" && mine !== undefined && mine.ended === undefined);
  const reading = useMemo(
    () =>
      mine === undefined
        ? undefined
        : read({ course, factionId, goal, scenario, state }, mine, { ...observation, battleOpen }),
    [battleOpen, course, factionId, goal, mine, observation, scenario, state]
  );
  useEffect(() => {
    if (reading === undefined || reading.run === mine) return;
    dispatch(tutorialSet({ run: reading.run, wanted: false }));
    if (reading.run.ended !== undefined) remember(deviceStorage(), reading.run.ended);
  }, [dispatch, mine, reading]);
  const step: StepView | undefined = reading?.run.ended === undefined ? reading?.step : undefined;

  // The last line's button is Done, which finishes the guide; any other Skip ends it early.
  const closing = step?.close !== undefined;
  const onSkip = useCallback(() => {
    if (mine === undefined) return;
    const ended = closing ? finish(mine) : skip(mine);
    dispatch(tutorialSet({ run: ended, wanted: false }));
    if (ended.ended !== undefined) remember(deviceStorage(), ended.ended);
  }, [closing, dispatch, mine]);
  const line = step === undefined ? undefined : t(step.line, step.values);
  const count = step === undefined ? "" : t("tutorial.stepShort", { step: step.index, total: step.total });
  const spoken =
    step === undefined || line === undefined
      ? ""
      : `${t("tutorial.step", { step: step.index, total: step.total })}. ${line}`;
  const ring = step?.pointer.kind === "place" ? step.pointer.territoryId : undefined;
  const skipLabel = step?.close === undefined ? t("tutorial.skip") : t(step.close);
  // The map rings a place with the same line and Skip.
  useEffect(() => {
    if (onGuide === undefined) return undefined;
    if (ring === undefined || line === undefined) {
      onGuide(undefined);
      return undefined;
    }
    onGuide({
      announce: false,
      closeLabel: skipLabel,
      count,
      onClose: onSkip,
      territoryId: ring,
      title: line
    });
    return () => {
      onGuide(undefined);
    };
  }, [count, line, onGuide, onSkip, ring, skipLabel]);

  return (
    <>
      <p aria-live="polite" className="visually-hidden" role="status">
        {spoken}
      </p>
      {step?.pointer.kind === "element" && line !== undefined ? (
        <ElementPointer
          count={count}
          element={step.pointer.element}
          detail={step.pointer.detail}
          line={line}
          onSkip={onSkip}
          skipLabel={skipLabel}
          skipName={step.close === undefined ? t("tutorial.skipLabel") : skipLabel}
          {...(step.pointer.territoryId === undefined
            ? {}
            : { place: scenario.index.territories.get(step.pointer.territoryId)?.name ?? "" })}
          stepKey={step.id}
        />
      ) : null}
    </>
  );
}
