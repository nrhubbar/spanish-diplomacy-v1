import { type JSX, useEffect, useState } from "react";
import "../../i18n/en/online";
import "../../i18n/en/onlineMore";
import { useT } from "../../i18n/useT";
import { useAppDispatch, useAppSelector, useSession } from "../../hooks";
import { reopenOrders, startNextTurn } from "../../state/gameActions";
import { refusalWords } from "./common";
import { forgetLastGame, purgeReadMarks, readMark, rememberLastGame, writeReadMark } from "./joinLink";
import { sentCount, useTimeLeft } from "./GameChip";
import { timeLeftText } from "../../presentation/screens/online/time";
import { useCanChangeOrders, useOnline } from "./OnlineContext";
import { StoppedCover } from "./StoppedCover";
import { LucideIcon } from "../../components/icons/lucide";

/** The quiet line while orders wait to be sent again: the network was down when they were changed. */
function UnsavedNote(): JSX.Element | null {
  const t = useT();
  const { remote } = useOnline();
  const [unsaved, setUnsaved] = useState(false);
  // After a wait, "Saved." for a moment, then nothing.
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    if (remote === undefined) return undefined;
    const { hasUnsaved, subscribeUnsaved } = remote.client.online;
    const first = window.setTimeout(() => {
      setUnsaved(hasUnsaved());
    }, 0);
    const stop = subscribeUnsaved((now) => {
      setUnsaved(now);
      setSaved(!now);
    });
    return () => {
      window.clearTimeout(first);
      stop();
    };
  }, [remote]);
  useEffect(() => {
    if (!saved) return undefined;
    const timer = window.setTimeout(() => {
      setSaved(false);
    }, 2500);
    return () => {
      window.clearTimeout(timer);
    };
  }, [saved]);
  if (!unsaved && !saved) return null;
  return (
    <p className="online-unsaved" data-saved={unsaved ? undefined : true} role="status">
      {unsaved ? t("online.unsaved") : t("onlineMore.saved")}
    </p>
  );
}

/**
 * The same seat's orders were changed on another device: the screen already shows the server's
 * copy, and this says so, in plain sight, until the player has read it (before End turn again).
 */
function ChangedElsewhere(): JSX.Element | null {
  const t = useT();
  const { remote } = useOnline();
  const [words, setWords] = useState<string | undefined>(undefined);
  useEffect(() => {
    if (remote === undefined) return undefined;
    return remote.client.subscribe((event) => {
      if (event.kind === "refused" && event.refusal.code === "orders-changed")
        setWords(refusalWords({ ...event.refusal, online: true }));
    });
  }, [remote]);
  if (words === undefined) return null;
  return (
    <div className="online-changed" role="alert">
      <p>{words}</p>
      <button
        onClick={() => {
          setWords(undefined);
        }}
        type="button"
      >
        {t("online.changed.ok")}
      </button>
    </div>
  );
}

/**
 * After Send: a calm line on the map until the turn is played or the orders are taken back: who it
 * waits for, the time left, and the way to change the orders. Hidden while a card covers the map.
 */
function SentNote(): JSX.Element | null {
  const t = useT();
  const dispatch = useAppDispatch();
  const { game } = useOnline();
  const canChange = useCanChangeOrders();
  const left = useTimeLeft(game?.status === "PLAYING" ? game.deadline : undefined);
  // One source for "sent" and "may change": the game as the server described it (not the turn's `ready`).
  if (game?.status !== "PLAYING" || !game.seats.some((seat) => seat.mine && seat.holder === "PERSON" && !seat.planning))
    return null;
  const { sent: done, total } = sentCount(game);
  const waiting = total - done;
  return (
    <div className="online-sent" role="status">
      <p>
        {waiting === 0
          ? t("onlineMore.game.playingNow")
          : waiting === 1
            ? t("onlineMore.game.waitingOne")
            : t("onlineMore.game.waitingMany", { count: waiting })}
        {left === undefined ? null : <span className="online-sent-time">{` ${timeLeftText(left, true)}`}</span>}
      </p>
      {canChange ? (
        <button
          className="with-icon"
          onClick={() => {
            dispatch(reopenOrders());
          }}
          type="button"
        >
          <LucideIcon name="pencil" />
          {t("onlineMore.game.changeOrders")}
        </button>
      ) : null}
    </div>
  );
}

/**
 * Remembers which turn's report this player has read, per game, on this device, so that coming
 * back to a game opens on the turn being planned instead of on the report they already read.
 * It also remembers the game for Start's way back, and forgets it when the sign-in ends.
 */
function ReportMemory(): null {
  const dispatch = useAppDispatch();
  const { remote } = useOnline();
  const gameId = useAppSelector((state) => state.game.view?.gameId);
  const read = useAppSelector((state) => state.game.readTurn);
  const session = useSession();
  // The report on screen is of a turn this player has already read (on an earlier visit): on to planning.
  const reportTurn = session.phase === "resolution" ? session.result.turnNumber : undefined;
  useEffect(() => {
    purgeReadMarks();
  }, []);
  useEffect(() => {
    if (gameId === undefined) return;
    rememberLastGame(gameId);
    const before = readMark(gameId);
    if (read !== undefined && read > before) writeReadMark(gameId, read);
    else {
      // Seen now: the mark's 30 days start again.
      if (before > 0) writeReadMark(gameId, before);
      if (reportTurn !== undefined && reportTurn <= before) dispatch(startNextTurn());
    }
  }, [dispatch, gameId, read, reportTurn]);
  // Signing out, or a sign-in that ran out, leaves nothing to go back to. A reload does not run this.
  useEffect(
    () =>
      remote?.auth.subscribe((state) => {
        if (state.kind === "signed-out") forgetLastGame();
      }),
    [remote]
  );
  // Leaving the game on purpose (Exit game) takes this layer away.
  useEffect(() => forgetLastGame, []);
  return null;
}

/** What sits over an online game's own screens: the paused cover, the unsaved note, and what follows Send. */
export function OnlineLayer(): JSX.Element {
  return (
    <>
      <StoppedCover />
      <ChangedElsewhere />
      <SentNote />
      <UnsavedNote />
      <ReportMemory />
    </>
  );
}

export default OnlineLayer;
