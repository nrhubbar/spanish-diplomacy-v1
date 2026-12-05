import { type JSX, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router";
import { Flag } from "../../components/Flag";
import type { FactionId } from "../../engine/types";
import type { OnlineGame } from "../../game/client";
import type { GameId } from "../../game/types";
import { useAppDispatch, useRegistry } from "../../hooks";
import type { Remote } from "../../remote";
import { joinOnlineGame } from "../../state/gameSlice";
import { paths } from "../../state/routing";
import "../../i18n/en/online";
import "../../i18n/en/onlineMore";
import { useT } from "../../i18n/useT";
import { Progress, useDoing, useHeadingFocus } from "./common";
import { inviteLink } from "./joinLink";
import { NotifySlot } from "./NotifySlot";
import { useOnline } from "./OnlineContext";
import { turnTimeWords } from "./timeWords";

type Told = "code" | "link" | undefined;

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
  const opening = useDoing();
  const acting = useDoing();
  const [told, setTold] = useState<Told>(undefined);
  const [opened, setOpened] = useState<OnlineGame | undefined>(undefined);
  const [confirming, setConfirming] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const { run } = opening;
  // "Code copied" is told for a few seconds, then goes.
  useEffect(() => {
    if (told === undefined) return undefined;
    const timer = window.setTimeout(() => { setTold(undefined); }, 4000);
    return () => { window.clearTimeout(timer); };
  }, [told]);
  const { attach, release } = online;

  useEffect(() => {
    // The game's views are taken from here on, and the store speaks to the online host.
    attach(remote);
    dispatch(joinOnlineGame(gameId as GameId));
    let current = true;
    void run(t("online.lobby.loading"), () => remote.client.online.open(gameId as GameId)).then((game) => { if (current && game !== undefined) setOpened(game); });
    return () => { current = false; };
  }, [attach, attempt, dispatch, gameId, remote, run, t]);

  const pushed = online.game?.gameId === gameId ? online.game : undefined;
  const game = pushed ?? opened;
  const scenario = game === undefined ? undefined : registry.require(game.scenarioId).scenario;

  const leaveToGames = (): void => {
    release();
    void navigate(paths.online);
  };
  const copyCode = (what: "code" | "link"): void => {
    if (game?.inviteCode === undefined) return;
    void copy(what === "code" ? game.inviteCode : inviteLink(game.inviteCode)).then((done) => { setTold(done ? what : undefined); });
  };
  const share = (): void => {
    if (game?.inviteCode === undefined || scenario === undefined) return;
    navigator.share({ text: t("online.lobby.shareText", { code: game.inviteCode, scenario: scenario.name }), title: scenario.name, url: inviteLink(game.inviteCode) }).catch(() => undefined);
  };
  const canShare = typeof navigator.share === "function";
  const doSeat = (factionId: FactionId, take: boolean): void => {
    if (game === undefined) return;
    void acting.run(take ? t("online.lobby.taking") : t("online.lobby.leaving"), () => (take ? remote.client.online.takeSeat(game.gameId, factionId) : remote.client.online.leaveSeat(game.gameId, factionId))).then((after) => { if (after !== undefined) online.report(after); });
  };
  const start = (): void => {
    if (game === undefined) return;
    void acting.run(t("online.lobby.starting"), () => remote.client.online.start(game.gameId)).then((after) => { if (after !== undefined) online.report(after); });
  };
  const remove = (): void => {
    if (game === undefined) return;
    void acting.run(t("online.lobby.deleting"), () => remote.client.online.deleteGame(game.gameId)).then((done) => { if (done !== undefined) leaveToGames(); });
  };

  const iHold = game?.seats.some((seat) => seat.mine) === true;
  const lobby = game?.status === "LOBBY";
  return (
    <main aria-labelledby="online-lobby-title" className="screen card-screen online-screen online-lobby">
      <h1 id="online-lobby-title" ref={heading} tabIndex={-1}>{scenario?.name ?? t("online.lobby.title")}</h1>
      {game === undefined ? <Progress busy={opening.busy} onRetry={() => { setAttempt((count) => count + 1); }} problem={opening.problem} /> : null}
      {game === undefined || scenario === undefined ? null : !lobby ? (
        <p className="screen-copy" role="status">{t("online.lobby.loading")}{"…"}</p>
      ) : (
        <>
          <p className="screen-copy">{turnTimeWords(game.timerMinutes)}</p>
          {game.inviteCode === undefined ? null : (
            <section aria-labelledby="online-code-label" className="invite">
              <p className="screen-kicker" id="online-code-label">{t("online.lobby.code")}</p>
              <p aria-labelledby="online-code-label" className="invite-code" data-code={game.inviteCode} role="group">{game.inviteCode}</p>
              <div className="invite-actions">
                <button className="secondary-button" onClick={() => { copyCode("code"); }} type="button">{t("online.lobby.copy")}</button>
                {canShare
                  ? <button className="secondary-button" onClick={share} type="button">{t("online.lobby.share")}</button>
                  : <button className="secondary-button" onClick={() => { copyCode("link"); }} type="button">{t("online.lobby.copyLink")}</button>}
              </div>
              <p className="invite-told" role="status">{told === "code" ? t("online.lobby.copied") : told === "link" ? t("online.lobby.linkCopied") : ""}</p>
            </section>
          )}
          <section aria-labelledby="online-sides">
            <h2 id="online-sides">{t("online.lobby.sides")}</h2>
            <ul className="action-rows seat-rows">
              {scenario.factions.map((faction) => {
                const seat = game.seats.find((candidate) => candidate.factionId === faction.id);
                const open = seat?.holder === "OPEN";
                return (
                  <li className="seat-row" data-holder={seat?.holder ?? "COMPUTER"} key={faction.id}>
                    <span className="seat-side"><Flag faction={faction} /><span className="seat-name">{faction.name}</span></span>
                    <span className="seat-who">{seat?.mine === true ? t("online.lobby.you") : seat?.holder === "PERSON" ? t("online.lobby.player") : open ? t("online.lobby.open") : t("online.lobby.computer")}</span>
                    {open && !iHold ? <button aria-label={`${t("online.lobby.take")} ${faction.name}`} disabled={acting.busy !== undefined} onClick={() => { doSeat(faction.id, true); }} type="button">{t("online.lobby.take")}</button> : null}
                    {seat?.mine === true ? <button aria-label={`${t("online.lobby.leave")} ${faction.name}`} className="secondary-button" disabled={acting.busy !== undefined} onClick={() => { doSeat(faction.id, false); }} type="button">{t("online.lobby.leave")}</button> : null}
                  </li>
                );
              })}
            </ul>
          </section>
          <p className="pane-hint">{game.host ? t("online.lobby.hostNote") : t("online.lobby.guestNote")}</p>
          <NotifySlot remote={remote} />
          {game.host ? (
            confirming ? (
              <div aria-label={t("online.lobby.deleteConfirm")} className="more-confirm" role="group">
                <p>{t("online.lobby.deleteConfirm")}</p>
                <div className="screen-actions">
                  <button data-tone="danger" disabled={acting.busy !== undefined} onClick={remove} type="button">{t("online.lobby.cancel")}</button>
                  <button autoFocus className="secondary-button" onClick={() => { setConfirming(false); }} type="button">{t("online.lobby.keep")}</button>
                </div>
              </div>
            ) : <button className="text-button online-delete" onClick={() => { setConfirming(true); }} type="button">{t("online.lobby.cancel")}</button>
          ) : null}
        </>
      )}
      {/* The foot rests on the card's bottom edge, as Setup's does: Start stays in reach however many sides there are. */}
      <footer className="setup-bar online-bar">
        <Progress busy={acting.busy} problem={acting.problem} />
        <div className="screen-actions">
          <button className="secondary-button" onClick={leaveToGames} type="button">{t("online.back")}</button>
          {lobby && game.host ? <button aria-disabled={acting.busy !== undefined} disabled={acting.busy !== undefined} onClick={start} type="button">{t("online.lobby.start")}</button> : null}
        </div>
      </footer>
    </main>
  );
}
