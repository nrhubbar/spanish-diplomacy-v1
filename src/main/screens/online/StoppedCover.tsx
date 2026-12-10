import { type JSX, useEffect, useRef } from "react";
import { useAppDispatch } from "../../hooks";
import { exitGame } from "../../state/gameActions";
import "../../i18n/en/online";
import { useT } from "../../i18n/useT";
import { Progress } from "./common";
import { useRemoteAction } from "./remoteAction";
import { useOnline } from "./OnlineContext";

/**
 * A game that is not running: over the game, why in a few words, Resume for the host (a game that
 * needs a newer version of the rules cannot be resumed yet), and the way back to the games.
 */
export function StoppedCover(): JSX.Element | null {
  const t = useT();
  const { game, release, remote } = useOnline();
  const dispatch = useAppDispatch();
  const doing = useRemoteAction();
  const title = useRef<HTMLHeadingElement>(null);
  const stopped = game?.status === "STOPPED";
  useEffect(() => {
    if (stopped) title.current?.focus();
  }, [stopped]);
  if (game === undefined || !stopped) return null;
  const why =
    game.reason === "idle"
      ? t("online.stopped.idle")
      : game.reason === "host"
        ? t("online.stopped.host")
        : game.reason === "needs-version"
          ? t("online.stopped.needsVersion")
          : game.reason === "too-large"
            ? t("online.stopped.tooLarge")
            : t("online.stopped.plain");
  const canResume = game.host && game.reason !== "needs-version" && game.reason !== "too-large";
  const resume = (): void => {
    if (remote === undefined) return;
    void doing.run(t("online.stopped.resuming"), () => remote.client.online.start(game.gameId));
  };
  const games = (): void => {
    // The guard takes a player who left for online play to the games.
    dispatch(exitGame({ to: "online" }));
    release();
  };
  return (
    <div aria-labelledby="online-stopped-title" aria-modal="true" className="pause-cover online-stopped" role="dialog">
      <div className="pause-card">
        <h2 id="online-stopped-title" ref={title} tabIndex={-1}>
          {t("online.stopped.title")}
        </h2>
        <p>
          {why}
          {game.reason === "needs-version" || game.reason === "too-large"
            ? ""
            : ` ${game.host ? t("online.stopped.hostCan") : t("online.stopped.guestCan")}`}
        </p>
        <Progress busy={doing.busy} onRetry={canResume ? resume : undefined} problem={doing.problem} />
        {canResume ? (
          <button disabled={doing.busy !== undefined} onClick={resume} type="button">
            {t("online.stopped.resume")}
          </button>
        ) : null}
        <button className="secondary-button" onClick={games} type="button">
          {t("online.stopped.games")}
        </button>
      </div>
    </div>
  );
}
