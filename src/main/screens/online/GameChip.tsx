import { type JSX, type SyntheticEvent, useEffect, useId, useRef, useState } from "react";
import { Flag } from "../../components/Flag";
import type { FactionId } from "../../engine/types";
import type { OnlineGame } from "../../game/client";
import { useRegistry } from "../../hooks";
import "../../i18n/en/online";
import { useT } from "../../i18n/useT";
import { Progress } from "./common";
import { useRemoteAction } from "./remoteAction";
import { useOnline } from "./OnlineContext";
import { timeLeftText } from "../../presentation/screens/online/time";
import { ShellIcon } from "../../components/header/ShellIcon";

/** The time to a deadline, kept up to date each second while the game is on screen. */
export function useTimeLeft(deadline: number | undefined): number | undefined {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (deadline === undefined) return undefined;
    const timer = window.setInterval(() => {
      setNow(Date.now());
    }, 1000);
    return () => {
      window.clearInterval(timer);
    };
  }, [deadline]);
  return deadline === undefined ? undefined : deadline - now;
}

const Tick = (): JSX.Element => (
  <svg aria-hidden="true" className="line-icon" focusable="false" viewBox="0 0 24 24">
    <path d="M5 12.5l4.5 4.5L19 7.5" />
  </svg>
);
const Hourglass = (): JSX.Element => (
  <svg aria-hidden="true" className="line-icon" focusable="false" viewBox="0 0 24 24">
    <path d="M7 4h10M7 20h10M8 4c0 5 8 5 8 8s-8 3-8 8M16 4c0 5-8 5-8 8" />
  </svg>
);

/** How many of the people in a game have sent their orders. */
export function sentCount(game: OnlineGame): { readonly sent: number; readonly total: number } {
  const people = game.seats.filter((seat) => seat.holder === "PERSON");
  return { sent: people.filter((seat) => !seat.planning).length, total: people.length };
}

/**
 * The top bar's online chip, where the turn clock sits: "1 of 2 sent" and the time left, and a
 * mark when someone has asked the host for a seat. It opens the "Orders sent" sheet. Absent in a
 * local game, and in a lobby.
 */
export function OnlineChip(): JSX.Element | null {
  const t = useT();
  const { game } = useOnline();
  const [open, setOpen] = useState(false);
  const left = useTimeLeft(game?.status === "PLAYING" ? game.deadline : undefined);
  if (game === undefined || game.status === "LOBBY") return null;
  const { sent, total } = sentCount(game);
  const asking = game.host && game.seats.some((seat) => seat.requested === true);
  return (
    <>
      <button
        aria-expanded={open}
        aria-haspopup="dialog"
        className="top-chip top-button online-chip"
        data-asking={asking}
        onClick={() => {
          setOpen(true);
        }}
        type="button"
      >
        <span aria-hidden="true" className="online-chip-count">
          {asking ? t("online.game.askingMark") : t("online.game.chip", { sent, total })}
        </span>
        <span className="visually-hidden">
          {asking ? t("online.game.askingMark") : t("online.game.chipSpoken", { sent, total })}
        </span>
        {left === undefined ? null : (
          <span className="online-chip-time" role="timer">
            {timeLeftText(left, true)}
          </span>
        )}
      </button>
      <OnlineSheet
        game={game}
        left={left}
        onClose={() => {
          setOpen(false);
        }}
        open={open}
      />
    </>
  );
}

interface SheetProps {
  readonly game: OnlineGame;
  readonly left: number | undefined;
  readonly onClose: () => void;
  readonly open: boolean;
}

/**
 * Who is still planning: each side's flag with a tick (orders sent) or an hourglass (still
 * planning), and the deadline. Of a person, that and the name they chose. The host sees a
 * request to take over a computer's side here, with Allow and Decline. A native modal dialog,
 * like Menu's: the title takes the focus, Escape and Close hand it back to the chip.
 */
export function OnlineSheet({ game, left, onClose, open }: SheetProps): JSX.Element {
  const t = useT();
  const registry = useRegistry();
  const { remote } = useOnline();
  const doing = useRemoteAction();
  const titleId = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const opener = useRef<Element | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog === null) return;
    if (open && !dialog.open) {
      opener.current = document.activeElement;
      dialog.showModal();
      titleRef.current?.focus();
    } else if (!open && dialog.open) {
      dialog.close();
      if (opener.current instanceof HTMLElement) opener.current.focus();
      opener.current = null;
    }
  }, [open]);

  const cancel = (event: SyntheticEvent): void => {
    event.preventDefault();
    onClose();
  };
  const answer = (factionId: FactionId, approve: boolean): void => {
    if (remote === undefined) return;
    void doing.run(t("online.game.answering"), () =>
      remote.client.online.answerSeatRequest(game.gameId, factionId, approve)
    );
  };
  const scenario = registry.require(game.scenarioId).scenario;
  const people = game.seats.filter((seat) => seat.holder === "PERSON");

  return (
    <dialog
      aria-labelledby={titleId}
      className="online-sheet"
      data-own-escape
      onCancel={cancel}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.stopPropagation();
          cancel(event);
        }
      }}
      ref={dialogRef}
    >
      {open ? (
        <>
          <div className="sheet-head">
            <h2 id={titleId} ref={titleRef} tabIndex={-1}>
              {t("online.game.sheetTitle")}
            </h2>
            <button aria-label={t("online.game.close")} className="card-close" onClick={onClose} type="button">
              <ShellIcon name="close" />
            </button>
          </div>
          <p className="online-deadline" role="timer">
            {left === undefined ? t("online.game.noDeadline") : t("online.game.deadline", { time: timeLeftText(left) })}
          </p>
          <ul className="action-rows seat-rows">
            {scenario.factions.map((faction) => {
              const seat = game.seats.find((candidate) => candidate.factionId === faction.id);
              if (seat === undefined) return null;
              const person = seat.holder === "PERSON";
              const waiting = person && seat.planning;
              // A person with a name is shown by it; one without is "Player N", N counting the people in the order of the sides.
              const who = seat.mine
                ? t("online.game.you")
                : (seat.name ??
                  t("online.game.player", {
                    n: people.findIndex((candidate) => candidate.factionId === seat.factionId) + 1
                  }));
              return (
                <li
                  className="seat-row"
                  data-state={person ? (waiting ? "planning" : "sent") : "computer"}
                  key={faction.id}
                >
                  <span className="seat-side">
                    <Flag faction={faction} />
                    <span className="seat-name">{faction.name}</span>
                  </span>
                  <span className="seat-who">
                    {person ? waiting ? <Hourglass /> : <Tick /> : null}
                    {person
                      ? `${who}: ${waiting ? t("online.game.planning") : t("online.game.sent")}`
                      : t("online.game.computer")}
                  </span>
                  {game.host && seat.requested === true ? (
                    <div
                      className="seat-request"
                      role="group"
                      aria-label={t("online.game.askTitle", { side: faction.name })}
                    >
                      <p>{t("online.game.askTitle", { side: faction.name })}</p>
                      <button
                        disabled={doing.busy !== undefined}
                        onClick={() => {
                          answer(faction.id, true);
                        }}
                        type="button"
                      >
                        {t("online.game.allow")}
                      </button>
                      <button
                        className="secondary-button"
                        disabled={doing.busy !== undefined}
                        onClick={() => {
                          answer(faction.id, false);
                        }}
                        type="button"
                      >
                        {t("online.game.decline")}
                      </button>
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
          <Progress busy={doing.busy} problem={doing.problem} />
          <p className="pane-hint">{t("online.game.resolves")}</p>
        </>
      ) : null}
    </dialog>
  );
}
