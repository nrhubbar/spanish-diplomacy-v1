import { type SyntheticEvent, type JSX, useCallback, useEffect, useRef, useState } from "react";
import { BackButton } from "../../components/BackButton";
import { useNavigate, useParams } from "react-router";
import { Flag } from "../../components/Flag";
import type { FactionId } from "../../engine/types";
import type { OnlineGame, OnlineResult } from "../../game/client";
import { useRegistry } from "../../hooks";
import type { Remote } from "../../remote";
import { onlinePaths } from "../../state/routing";
import { record } from "../../telemetry";
import "../../i18n/en/online";
import "../../i18n/en/onlineMore";
import { useT } from "../../i18n/useT";
import { Progress, useHeadingFocus } from "./common";
import { useRemoteAction } from "./remoteAction";
import { cleanCode, looksLikeCode } from "./joinLink";
import { turnTimeWords } from "../../presentation/screens/online/timeWords";
import { LucideIcon } from "../../components/icons/lucide";

/** Join with a code: type it (or arrive with it from a link), see the game, take a side or ask to take one over. */
export function JoinGame({ remote }: { readonly remote: Remote }): JSX.Element {
  const t = useT();
  const navigate = useNavigate();
  const registry = useRegistry();
  const heading = useHeadingFocus();
  const finding = useRemoteAction();
  const acting = useRemoteAction();
  const { code: given } = useParams();
  const [typed, setTyped] = useState(given === undefined ? "" : cleanCode(given));
  const [game, setGame] = useState<OnlineGame | undefined>(undefined);
  const [asked, setAsked] = useState(false);
  const [shape, setShape] = useState<string | undefined>(undefined);
  // The side whose button was pressed last: what went wrong is told under it, where the player is looking.
  const [target, setTarget] = useState<FactionId | undefined>(undefined);
  const [foundCode, setFoundCode] = useState<string | undefined>(undefined);
  const problemRef = useRef<HTMLDivElement>(null);
  const code = cleanCode(typed);
  const { run: runFind } = finding;
  const { run: runTake } = acting;

  // A game still in its lobby takes the player in: their side is chosen there, so the first open one is theirs for now.
  const enter = useCallback(
    (found: OnlineGame, wanted: string): void => {
      const lobby = (): void => {
        void navigate(onlinePaths.game(found.gameId), { replace: true });
      };
      if (found.seats.some((seat) => seat.mine)) {
        lobby();
        return;
      }
      const firstOpen = (seen: OnlineGame): FactionId | undefined =>
        registry
          .require(seen.scenarioId)
          .scenario.factions.find(
            (faction) => seen.seats.find((seat) => seat.factionId === faction.id)?.holder === "OPEN"
          )?.id;
      if (firstOpen(found) === undefined) return;
      // Someone may take the side first: look again and try the next open one, once per side.
      const take = async (): Promise<OnlineResult<OnlineGame>> => {
        let seen = found;
        for (let tries = 0; tries < found.seats.length; tries += 1) {
          const open = firstOpen(seen);
          if (open === undefined) break;
          const taken = await remote.client.online.takeSeat(seen.gameId, open, wanted);
          if (taken.ok || taken.refusal.code !== "seat-taken") return taken;
          const again = await remote.client.online.find({ inviteCode: wanted });
          if (!again.ok) return taken;
          seen = again.value;
          setGame(seen);
          if (seen.seats.some((seat) => seat.mine)) return again;
        }
        return { ok: false, refusal: { code: "seat-taken" } };
      };
      void runTake(t("online.join.taking"), take).then((after) => {
        if (after === undefined) return;
        record("game-joined", { scenario: after.scenarioId });
        lobby();
      });
    },
    [navigate, registry, remote, runTake, t]
  );

  const find = useCallback(
    (wanted: string): void => {
      setGame(undefined);
      setAsked(false);
      if (!looksLikeCode(wanted)) {
        setShape(t("online.join.codeHint"));
        return;
      }
      setShape(undefined);
      setTarget(undefined);
      void runFind(t("online.join.finding"), () => remote.client.online.find({ inviteCode: wanted })).then((found) => {
        setGame(found);
        setFoundCode(found === undefined ? undefined : wanted);
        if (found !== undefined && found.status === "LOBBY") enter(found, wanted);
      });
    },
    [enter, remote, runFind, t]
  );

  // The list of sides stays true while it is open: another player may take a side at any moment.
  const refresh = useCallback((): void => {
    if (foundCode === undefined) return;
    void remote.client.online.find({ inviteCode: foundCode }).then((again) => {
      if (again.ok) setGame(again.value);
    });
  }, [foundCode, remote]);
  useEffect(() => {
    if (foundCode === undefined) return undefined;
    const timer = window.setInterval(refresh, 5000);
    const back = (): void => {
      if (document.visibilityState === "visible") refresh();
    };
    document.addEventListener("visibilitychange", back);
    window.addEventListener("focus", back);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", back);
      window.removeEventListener("focus", back);
    };
  }, [foundCode, refresh]);
  const problem = acting.problem;
  useEffect(() => {
    if (problem === undefined) return;
    refresh();
    problemRef.current?.focus();
  }, [problem, refresh]);

  // Arriving with a code (a shared link): look it up at once.
  useEffect(() => {
    if (given === undefined) return undefined;
    const first = window.setTimeout(() => {
      find(cleanCode(given));
    }, 0);
    return () => {
      window.clearTimeout(first);
    };
    // Only on arrival: later looks are the player's own.
  }, [find, given]);

  const submit = (event: SyntheticEvent): void => {
    event.preventDefault();
    find(code);
  };
  const scenario = game === undefined ? undefined : registry.require(game.scenarioId).scenario;
  const mine = game?.seats.some((seat) => seat.mine) === true;
  const started = game !== undefined && game.status !== "LOBBY";

  const mySide = scenario?.factions.find((faction) =>
    game?.seats.some((seat) => seat.mine && seat.factionId === faction.id)
  )?.name;
  const sides =
    scenario === undefined || game === undefined
      ? []
      : scenario.factions.map((faction) => {
          const seat = game.seats.find((candidate) => candidate.factionId === faction.id);
          return {
            askable: started && seat?.holder === "COMPUTER" && !mine,
            faction,
            seat
          };
        });
  const pickable = sides.filter((side) => side.askable);
  const others = sides.filter((side) => !side.askable);

  const ask = (factionId: FactionId): void => {
    if (game === undefined) return;
    setTarget(factionId);
    void acting
      .run(t("online.join.asking"), () => remote.client.online.requestSeat(game.gameId, factionId, code))
      .then((after) => {
        if (after !== undefined) setAsked(true);
      });
  };

  return (
    <main aria-labelledby="online-join-title" className="screen card-screen online-screen">
      <h1 id="online-join-title" ref={heading} tabIndex={-1}>
        {t("online.join.title")}
      </h1>
      <form className="online-form" onSubmit={submit}>
        <label className="online-field">
          {t("online.join.codeLabel")}
          <input
            autoCapitalize="characters"
            autoComplete="off"
            className="online-code-input"
            maxLength={12}
            onChange={(event) => {
              setTyped(event.target.value);
            }}
            spellCheck={false}
            type="text"
            value={typed}
          />
          <span className="pane-hint">{t("online.join.codeHint")}</span>
        </label>
        {shape === undefined ? null : (
          <p className="inline-feedback" role="alert">
            {shape}
          </p>
        )}
        <Progress busy={finding.busy} problem={finding.problem} />
        <div className="screen-actions">
          <button
            aria-disabled={finding.busy !== undefined}
            className="with-icon"
            disabled={finding.busy !== undefined}
            type="submit"
          >
            <LucideIcon name="search" />
            {t("online.join.find")}
          </button>
        </div>
      </form>
      {game === undefined || scenario === undefined ? null : (
        <section aria-labelledby="online-join-found" className="online-found">
          <h2 id="online-join-found">{t("online.join.summary", { scenario: scenario.name })}</h2>
          <p className="screen-copy">{turnTimeWords(game.timerMinutes)}</p>
          {mine ? (
            <p className="screen-copy" role="status">
              {started && mySide !== undefined
                ? t("onlineMore.join.youHave", { side: mySide })
                : t("online.join.yours")}
            </p>
          ) : (
            <p className="screen-copy">{started ? t("online.join.pickStarted") : t("online.join.allTaken")}</p>
          )}
          {pickable.length > 0 ? (
            <>
              <h3 className="seat-group">{t("onlineMore.join.computerSides")}</h3>
              <ul className="action-rows seat-rows seat-rows-compact">
                {pickable.map(({ faction }) => {
                  return (
                    <li className="seat-row" key={faction.id}>
                      <span className="seat-side">
                        <Flag faction={faction} />
                        <span className="seat-name">{faction.name}</span>
                      </span>
                      <button
                        aria-disabled={acting.busy !== undefined || asked}
                        aria-label={t("online.join.askSide", { side: faction.name })}
                        disabled={acting.busy !== undefined || asked}
                        onClick={() => {
                          ask(faction.id);
                        }}
                        type="button"
                      >
                        {t("onlineMore.join.askShort")}
                      </button>
                      {target === faction.id && problem !== undefined ? (
                        <div
                          className="inline-feedback online-problem seat-problem"
                          ref={problemRef}
                          role="alert"
                          tabIndex={-1}
                        >
                          <p>{problem}</p>
                        </div>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            </>
          ) : null}
          {others.length > 0 ? (
            <>
              <h3 className="seat-group">{t("onlineMore.join.takenSides")}</h3>
              <ul className="action-rows seat-rows seat-rows-compact">
                {others.map(({ faction, seat }) => {
                  return (
                    <li className="seat-row" key={faction.id}>
                      <span className="seat-side">
                        <Flag faction={faction} />
                        <span className="seat-name">{faction.name}</span>
                      </span>
                      <span className="seat-who">
                        {seat?.mine === true
                          ? t("online.lobby.you")
                          : seat?.holder === "PERSON"
                            ? t("online.lobby.player")
                            : seat?.holder === "OPEN"
                              ? t("onlineMore.join.openShort")
                              : t("online.lobby.computer")}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </>
          ) : null}
          <Progress busy={acting.busy} problem={target === undefined ? problem : undefined} />
          {asked ? (
            <p className="screen-copy" role="status">
              {t("online.join.asked")}
            </p>
          ) : null}
          <div className="screen-actions">
            {mine ? (
              <button
                className="with-icon"
                onClick={() => {
                  void navigate(onlinePaths.game(game.gameId), { replace: true });
                }}
                type="button"
              >
                <LucideIcon name={started ? "play" : "log-in"} />
                {started ? t("onlineMore.join.play") : t("online.join.open")}
              </button>
            ) : null}
          </div>
        </section>
      )}
      <div className="screen-actions online-foot">
        <BackButton to={onlinePaths.games} />
      </div>
    </main>
  );
}
