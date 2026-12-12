import { type JSX, useEffect, useState } from "react";
import { BackButton } from "../../components/BackButton";
import { LucideIcon } from "../../components/icons/lucide";
import { useClick } from "../../components/MenuButton";
import { useNavigate, useParams } from "react-router";
import { Flag } from "../../components/Flag";
import type { FactionId } from "../../engine/types";
import type { OnlineGame } from "../../game/client";
import type { GameId } from "../../game/types";
import { useAppDispatch, useRegistry } from "../../hooks";
import type { Remote } from "../../remote";
import { joinOnlineGame } from "../../state/gameActions";
import { onlinePaths } from "../../state/routing";
import "../../i18n/en/online";
import "../../i18n/en/onlineMore";
import { useT } from "../../i18n/useT";
import { Progress, useHeadingFocus } from "./common";
import { useRemoteAction } from "./remoteAction";
import { inviteLink } from "./joinLink";
import { NotifySlot } from "./NotifySlot";
import { useOnline } from "./OnlineContext";
import { voicesOf } from "../../presentation/screens/diplomacy/chat";
import { lobbyRows, newestId, startState, unreadCount } from "../../presentation/screens/lobby";
import { LobbyChat, useLobbyChat } from "./LobbyChat";
import { turnTimeWords } from "../../presentation/screens/online/timeWords";
import { LoadingText } from "../../components/LoadingText";

type Told = "code" | "link" | undefined;
type Tab = "chat" | "sides";

/** Copies to the clipboard; false where the browser will not. */
async function copy(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/**
 * The lobby of one game: the invite code in large type with Copy and Share, the sides as rows (who
 * holds each: You, another player, or open and played by the computer), Take and Leave, the host's
 * Start. A game already under way is opened from here too: its views arrive and the game's own
 * screens take over (the session guard moves the player there).
 */
export function Lobby({ remote }: { readonly remote: Remote }): JSX.Element {
  const t = useT();
  const { gameId = "" } = useParams();
  const navigate = useNavigate();
  const dispatch = useAppDispatch();
  const registry = useRegistry();
  const online = useOnline();
  const heading = useHeadingFocus();
  const opening = useRemoteAction();
  const acting = useRemoteAction();
  const [told, setTold] = useState<Told>(undefined);
  const [opened, setOpened] = useState<OnlineGame | undefined>(undefined);
  const [confirming, setConfirming] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [tab, setTab] = useState<Tab>("sides");
  const [seenId, setSeenId] = useState<string | undefined>(undefined);
  const click = useClick();
  const { run } = opening;
  // "Code copied" is told for a few seconds, then goes.
  useEffect(() => {
    if (told === undefined) return undefined;
    const timer = window.setTimeout(() => {
      setTold(undefined);
    }, 4000);
    return () => {
      window.clearTimeout(timer);
    };
  }, [told]);
  const { attach, release } = online;

  useEffect(() => {
    // The game's views are taken from here on, and the store speaks to the online host.
    attach(remote);
    dispatch(joinOnlineGame(gameId as GameId));
    let current = true;
    void run(t("online.lobby.loading"), () => remote.client.online.open(gameId as GameId)).then((game) => {
      if (current && game !== undefined) setOpened(game);
    });
    return () => {
      current = false;
    };
  }, [attach, attempt, dispatch, gameId, remote, run, t]);

  const pushed = online.game?.gameId === gameId ? online.game : undefined;
  const game = pushed ?? opened;
  const scenario = game === undefined ? undefined : registry.require(game.scenarioId).scenario;

  const iHold = game?.seats.some((seat) => seat.mine) === true;
  const mySide = game?.seats.find((seat) => seat.mine)?.factionId;
  const [messages, setMessages] = useLobbyChat(remote, game, mySide);
  // While the Chat tab is open everything said is read.
  const newest = newestId(messages);
  const unread = tab === "chat" ? 0 : unreadCount(messages, seenId);

  const leaveToGames = (): void => {
    release();
    void navigate(onlinePaths.games);
  };
  const copyCode = (what: "code" | "link"): void => {
    if (game?.inviteCode === undefined) return;
    void copy(what === "code" ? game.inviteCode : inviteLink(game.inviteCode)).then((done) => {
      setTold(done ? what : undefined);
    });
  };
  const share = (): void => {
    if (game?.inviteCode === undefined || scenario === undefined) return;
    navigator
      .share({
        text: t("online.lobby.shareText", { code: game.inviteCode, scenario: scenario.name }),
        title: scenario.name,
        url: inviteLink(game.inviteCode)
      })
      .catch(() => undefined);
  };
  const canShare = typeof navigator.share === "function";
  const doSeat = (factionId: FactionId, take: boolean): void => {
    if (game === undefined) return;
    void acting.change(take ? t("online.lobby.taking") : t("online.lobby.leaving"), () =>
      take
        ? remote.client.online.takeSeat(game.gameId, factionId, undefined, iHold ? { move: true } : undefined)
        : remote.client.online.leaveSeat(game.gameId, factionId)
    );
  };
  const toggleReady = (ready: boolean): void => {
    if (game === undefined) return;
    click();
    void acting.change(t("online.lobby.readying"), () => remote.client.online.setReady(game.gameId, ready));
  };
  const start = (): void => {
    if (game === undefined) return;
    click();
    void acting.change(t("online.lobby.starting"), () => remote.client.online.start(game.gameId));
  };
  const remove = (): void => {
    if (game === undefined) return;
    void acting
      .run(t("online.lobby.deleting"), () => remote.client.online.deleteGame(game.gameId))
      .then((done) => {
        if (done !== undefined) leaveToGames();
      });
  };

  const lobby = game?.status === "LOBBY";
  const factions = new Map((scenario?.factions ?? []).map((faction) => [faction.id, faction] as const));
  const rows =
    game === undefined || scenario === undefined
      ? []
      : lobbyRows(
          game,
          scenario.factions.map((x) => x.id)
        );
  const me = game?.seats.find((seat) => seat.mine);
  const waiting = game === undefined ? { enabled: false, waiting: 0 } : startState(game);
  const tabs: readonly { readonly id: Tab; readonly label: string }[] = [
    { id: "sides", label: t("online.lobby.tabSides") },
    { id: "chat", label: t("online.lobby.tabChat") }
  ];
  return (
    <main aria-labelledby="online-lobby-title" className="screen card-screen online-screen online-lobby">
      <BackButton onBack={leaveToGames} top />
      <h1 id="online-lobby-title" ref={heading} tabIndex={-1}>
        {scenario?.name ?? t("online.lobby.title")}
      </h1>
      {game === undefined ? (
        <Progress
          busy={opening.busy}
          onRetry={() => {
            setAttempt((count) => count + 1);
          }}
          problem={opening.problem}
        />
      ) : null}
      {game === undefined || scenario === undefined ? null : !lobby ? (
        <p className="screen-copy" role="status">
          <LoadingText text={t("online.lobby.loading")} />
        </p>
      ) : (
        <>
          <p className="screen-copy">{turnTimeWords(game.timerMinutes)}</p>
          {game.inviteCode === undefined ? null : (
            <section aria-labelledby="online-code-label" className="invite">
              <p className="screen-kicker" id="online-code-label">
                {t("online.lobby.code")}
              </p>
              <p aria-labelledby="online-code-label" className="invite-code" data-code={game.inviteCode} role="group">
                {game.inviteCode}
              </p>
              <div className="invite-actions">
                <button
                  className="secondary-button"
                  onClick={() => {
                    copyCode("code");
                  }}
                  type="button"
                >
                  <LucideIcon name="copy" />
                  {t("online.lobby.copy")}
                </button>
                {canShare ? (
                  <button className="secondary-button" onClick={share} type="button">
                    <LucideIcon name="share-2" />
                    {t("online.lobby.share")}
                  </button>
                ) : (
                  <button
                    className="secondary-button"
                    onClick={() => {
                      copyCode("link");
                    }}
                    type="button"
                  >
                    <LucideIcon name="link" />
                    {t("online.lobby.copyLink")}
                  </button>
                )}
              </div>
              <p className="invite-told" role="status">
                {told === "code" ? t("online.lobby.copied") : told === "link" ? t("online.lobby.linkCopied") : ""}
              </p>
            </section>
          )}
          <div className="lobby-tabs" role="tablist">
            {tabs.map(({ id, label }) => {
              const count = id === "chat" ? unread : 0;
              return (
                <button
                  aria-controls="online-lobby-panel"
                  aria-label={count > 0 ? t("online.lobby.unread", { count: String(count) }) : label}
                  aria-selected={tab === id}
                  id={`online-tab-${id}`}
                  key={id}
                  onClick={() => {
                    click();
                    // Leaving Chat, everything said so far has been read.
                    if (tab === "chat") setSeenId(newest);
                    setTab(id);
                  }}
                  role="tab"
                  type="button"
                >
                  {label}
                  {count > 0 ? (
                    <span aria-hidden="true" className="lobby-badge">
                      {count}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
          <div aria-labelledby={`online-tab-${tab}`} id="online-lobby-panel" role="tabpanel">
            {tab === "chat" ? (
              <LobbyChat
                game={game}
                limit={voicesOf(scenario).limits.textMax}
                messages={messages}
                factions={factions}
                onTalk={setMessages}
                remote={remote}
                side={mySide}
              />
            ) : (
              <>
                <ul className="action-rows seat-rows">
                  {scenario.factions.map((faction) => {
                    const row = rows.find((candidate) => candidate.factionId === faction.id);
                    return (
                      <li className="seat-row" data-holder={row?.who ?? "open"} key={faction.id}>
                        <span className="seat-side">
                          <Flag faction={faction} />
                          <span className="seat-name">{faction.name}</span>
                        </span>
                        <span className="seat-who">
                          {row?.who === "you"
                            ? t("online.lobby.you")
                            : row?.who === "player"
                              ? (game.seats.find((seat) => seat.factionId === faction.id)?.name ??
                                t("online.lobby.player"))
                              : t("online.lobby.open")}
                          {row === undefined || row.status === "open" ? null : (
                            <span className="seat-chip" data-status={row.status}>
                              {row.status === "ready" ? <LucideIcon name="check" /> : null}
                              {row.status === "host"
                                ? t("online.lobby.hostSeat")
                                : row.status === "ready"
                                  ? t("online.lobby.ready")
                                  : t("online.lobby.notReady")}
                            </span>
                          )}
                        </span>
                        {row?.take === true ? (
                          <button
                            aria-label={t("online.lobby.takeSide", { side: faction.name })}
                            disabled={acting.busy !== undefined}
                            onClick={() => {
                              doSeat(faction.id, true);
                            }}
                            type="button"
                          >
                            {t("online.lobby.take")}
                          </button>
                        ) : null}
                        {row?.leave === true ? (
                          <button
                            aria-label={t("online.lobby.leaveSide", { side: faction.name })}
                            className="secondary-button"
                            disabled={acting.busy !== undefined}
                            onClick={() => {
                              doSeat(faction.id, false);
                            }}
                            type="button"
                          >
                            {t("online.lobby.leave")}
                          </button>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
                <p className="pane-hint">{game.host ? t("online.lobby.hostNote") : t("online.lobby.guestNote")}</p>
                <NotifySlot remote={remote} />
                {game.host ? (
                  confirming ? (
                    <div aria-label={t("online.lobby.deleteConfirm")} className="more-confirm" role="group">
                      <p>{t("online.lobby.deleteConfirm")}</p>
                      <div className="screen-actions">
                        <button
                          className="with-icon"
                          data-tone="danger"
                          disabled={acting.busy !== undefined}
                          onClick={remove}
                          type="button"
                        >
                          <LucideIcon name="trash-2" />
                          {t("online.lobby.cancel")}
                        </button>
                        <button
                          autoFocus
                          className="secondary-button with-icon"
                          onClick={() => {
                            setConfirming(false);
                          }}
                          type="button"
                        >
                          <LucideIcon name="undo-2" />
                          {t("online.lobby.keep")}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      className="text-button online-delete with-icon"
                      onClick={() => {
                        setConfirming(true);
                      }}
                      type="button"
                    >
                      <LucideIcon name="trash-2" />
                      {t("online.lobby.cancel")}
                    </button>
                  )
                ) : null}
              </>
            )}
          </div>
        </>
      )}
      {/* The foot rests on the card's bottom edge, as Setup's does: Ready and Start stay in reach however many sides there are. */}
      <footer className="setup-bar online-bar">
        <Progress busy={acting.busy} problem={acting.problem} />
        {lobby && game.host ? (
          <>
            <p className="online-bar-hint">
              {waiting.enabled
                ? t("online.lobby.allReady")
                : t("online.lobby.waitingFor", { count: String(waiting.waiting) })}
            </p>
            <div className="screen-actions">
              <button
                aria-disabled={acting.busy !== undefined || !waiting.enabled}
                disabled={acting.busy !== undefined || !waiting.enabled}
                className="with-icon"
                onClick={start}
                type="button"
              >
                <LucideIcon name="play" />
                {t("online.lobby.start")}
              </button>
            </div>
          </>
        ) : lobby && me !== undefined ? (
          <>
            <p className="online-bar-hint">{me.ready ? t("online.lobby.readyWait") : t("online.lobby.readyHint")}</p>
            <div className="screen-actions">
              <button
                aria-pressed={me.ready}
                className="with-icon"
                disabled={acting.busy !== undefined}
                onClick={() => {
                  toggleReady(!me.ready);
                }}
                type="button"
              >
                <LucideIcon name="check" />
                {t("online.lobby.ready")}
              </button>
            </div>
          </>
        ) : null}
      </footer>
    </main>
  );
}
