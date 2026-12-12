import { type JSX, useCallback, useEffect, useState } from "react";
import { BackButton } from "../../components/BackButton";
import { useNavigate } from "react-router";
import { Flag } from "../../components/Flag";
import type { OnlineGame } from "../../game/client";
import { useRegistry } from "../../hooks";
import type { Remote } from "../../remote";
import { onlinePaths, paths } from "../../state/routing";
import "../../i18n/en/online";
import { useT } from "../../i18n/useT";
import { Progress, refusalWords, useHeadingFocus } from "./common";
import { useOnline } from "./OnlineContext";
import { signOutOf } from "./push";
import { timeLeftText } from "../../presentation/screens/online/time";
import { LucideIcon } from "../../components/icons/lucide";

/** How often the list looks again while it is on screen. It is not pushed, so a modest timer and the page coming back keep it fresh. */
const refreshMs = 30_000;

/** The one thing a row says of a game: whose move it is, and when it is due. */
export function gameStatus(
  game: OnlineGame,
  now: number
): {
  readonly key: "ended" | "lobby" | "others" | "sent" | "settingUp" | "stopped" | "stuck" | "you";
  readonly left?: string;
} {
  if (game.status === "SETTING_UP") return { key: "settingUp" };
  if (game.status === "STUCK") return { key: "stuck" };
  if (game.status === "LOBBY") return { key: "lobby" };
  if (game.status === "ENDED") return { key: "ended" };
  if (game.status === "STOPPED") return { key: "stopped" };
  const mine = game.seats.filter((seat) => seat.mine);
  const left = game.deadline === undefined ? {} : { left: timeLeftText(game.deadline - now) };
  if (mine.some((seat) => seat.planning)) return { key: "you", ...left };
  return { key: mine.length > 0 ? "sent" : "others", ...left };
}

const rank = (game: OnlineGame): number =>
  game.status === "ENDED"
    ? 3
    : game.status === "STOPPED" || game.status === "STUCK"
      ? 2
      : game.status === "PLAYING" && game.seats.some((seat) => seat.mine && seat.planning)
        ? 0
        : 1;

export function GamesList({
  name,
  remote
}: {
  readonly name?: string | undefined;
  readonly remote: Remote;
}): JSX.Element {
  const t = useT();
  const navigate = useNavigate();
  const registry = useRegistry();
  const { release } = useOnline();
  const heading = useHeadingFocus();
  const [games, setGames] = useState<readonly OnlineGame[] | undefined>(undefined);
  const [problem, setProblem] = useState<string | undefined>(undefined);
  const [now, setNow] = useState(() => Date.now());

  // The list is shown outside any game: the in-process host is the store's again.
  useEffect(() => {
    release();
  }, [release]);

  const look = useCallback(async (): Promise<void> => {
    const answer = await remote.client.online
      .list()
      .catch(() => ({ ok: false as const, refusal: { code: "internal" as const } }));
    setNow(Date.now());
    if (answer.ok) {
      setGames(answer.value);
      setProblem(undefined);
    } else setProblem(refusalWords(answer.refusal));
  }, [remote]);

  useEffect(() => {
    // Not in the effect's own turn: the first look is queued, so the screen is drawn first.
    const first = window.setTimeout(() => {
      void look();
    }, 0);
    const again = (): void => {
      if (document.visibilityState === "visible") void look();
    };
    document.addEventListener("visibilitychange", again);
    const timer = window.setInterval(again, refreshMs);
    return () => {
      window.clearTimeout(first);
      document.removeEventListener("visibilitychange", again);
      window.clearInterval(timer);
    };
  }, [look]);

  const sorted = games === undefined ? [] : [...games].sort((a, b) => rank(a) - rank(b));
  return (
    <main aria-labelledby="online-games-title" className="screen card-screen online-screen">
      <h1 id="online-games-title" ref={heading} tabIndex={-1}>
        {t("online.games.title")}
      </h1>
      {name === undefined ? null : <p className="screen-copy online-who">{t("online.games.signedIn", { name })}</p>}
      <div className="screen-actions online-actions">
        <button
          className="with-icon"
          onClick={() => {
            void navigate(onlinePaths.new);
          }}
          type="button"
        >
          <LucideIcon name="plus" />
          {t("online.games.new")}
        </button>
        <button
          className="secondary-button with-icon"
          onClick={() => {
            void navigate(onlinePaths.join());
          }}
          type="button"
        >
          <LucideIcon name="hash" />
          {t("online.games.join")}
        </button>
      </div>
      <section aria-label={t("online.games.title")} className="online-games">
        {games === undefined && problem === undefined ? <Progress busy={t("online.games.loading")} /> : null}
        {problem === undefined ? null : (
          <Progress
            onRetry={() => {
              void look();
            }}
            problem={problem}
          />
        )}
        {games?.length === 0 ? <p className="screen-copy online-empty">{t("online.games.empty")}</p> : null}
        {sorted.length === 0 ? null : (
          <ul className="action-rows game-rows">
            {sorted.map((game) => {
              const scenario = registry.require(game.scenarioId).scenario;
              const side = game.seats.find((seat) => seat.mine);
              const faction = scenario.factions.find((candidate) => candidate.id === side?.factionId);
              const status = gameStatus(game, now);
              return (
                <li key={game.gameId}>
                  <button
                    className="game-row"
                    data-status={status.key}
                    onClick={() => {
                      void navigate(onlinePaths.game(game.gameId));
                    }}
                    type="button"
                  >
                    {faction === undefined ? <span className="game-row-flag" /> : <Flag faction={faction} />}
                    <span className="game-row-name">{scenario.name}</span>
                    <span className="game-row-turn">
                      {game.status === "LOBBY" || game.status === "SETTING_UP"
                        ? ""
                        : t("online.games.turn", { turn: game.turnNumber })}
                    </span>
                    <span className="game-row-status">
                      {t(`online.status.${status.key}`)}
                      {game.hostName === undefined || game.host ? null : (
                        <>
                          {" "}
                          {"·"} {t("online.games.host", { name: game.hostName })}
                        </>
                      )}
                      {status.left === undefined ? null : (
                        <>
                          {" "}
                          {"·"} {t("online.status.left", { time: status.left })}
                        </>
                      )}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>
      <div className="screen-actions online-foot">
        <BackButton to={paths.home} />
        <button
          className="text-button online-signout with-icon"
          onClick={() => {
            void signOutOf(remote);
          }}
          type="button"
        >
          <LucideIcon name="log-out" />
          {t("online.signOut")}
        </button>
      </div>
    </main>
  );
}
