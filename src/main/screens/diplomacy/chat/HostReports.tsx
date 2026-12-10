import { type JSX, useCallback, useEffect, useRef, useState } from "react";
import { reportReasons, type ReportReason } from "../../../engine/types";
import { useAppDispatch } from "../../../hooks";
import { useT } from "../../../i18n/useT";
import "../../../i18n/en/chatScreen";
import { hostRefusalText } from "../../../presentation/words/hostRefusals";
import type { HostReport } from "../../../remote/wire";
import { useDiplomacy } from "../context";
import { sideName } from "../../../presentation/screens/diplomacy/words";
import { messageJumpAsked, messageJumpDone } from "../../../state/uiSlice";
import { type ChatPort, type HostRefusal, useChatPort } from "./port";

/** What an unknown reason code is called. */
const fallback: ReportReason = "other";

type Host = NonNullable<ChatPort["host"]>;

/** What was read, for the port it was read from: another seat or game never sees it. */
interface Held {
  readonly cleared: boolean;
  readonly port: Host;
  readonly problem?: string;
  readonly reports: readonly HostReport[];
}

/**
 * What the host reads of reported messages, on the Diplomacy tab: nothing at all unless the host
 * has some to read. Full details (who, where, why) only come for a conversation the host's own seat
 * is in, and only those can be shown; the rest are a turn and a Clear. Local games have no host in
 * this sense and show nothing.
 */
export function HostReports(): JSX.Element | null {
  const t = useT();
  const dispatch = useAppDispatch();
  const port = useChatPort()?.host;
  const { scenario, state } = useDiplomacy();
  const [held, setHeld] = useState<Held | undefined>(undefined);
  const heading = useRef<HTMLHeadingElement>(null);
  const list = useRef<HTMLUListElement>(null);
  /** Counts the reads and clears started: an answer older than the last clear is not believed. */
  const latest = useRef(0);
  const alive = useRef(true);
  const refocus = useRef<number | undefined>(undefined);
  const turn = state.turnNumber;
  // Back on the list: whatever was wanted in a conversation is no longer.
  useEffect(() => {
    dispatch(messageJumpDone());
  }, [dispatch]);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const reload = useCallback(() => {
    if (port === undefined) return;
    latest.current += 1;
    const mine = latest.current;
    port.reports().then(
      (found) => {
        if (alive.current && mine === latest.current && found !== undefined)
          setHeld((now) => ({
            cleared: now?.port === port && now.cleared,
            port,
            reports: found,
            ...(now?.port === port && now.problem !== undefined ? { problem: now.problem } : {})
          }));
      },
      () => undefined
    );
  }, [port]);
  useEffect(() => {
    reload();
  }, [reload, turn]);
  const mine = held?.port === port ? held : undefined;
  const reports = mine?.reports ?? [];
  // After a row goes, the keyboard goes to the next row's button, or to the heading when none is left.
  useEffect(() => {
    if (refocus.current === undefined) return;
    const buttons = list.current?.querySelectorAll<HTMLElement>("[data-clear]");
    const next =
      buttons === undefined || buttons.length === 0
        ? heading.current
        : buttons[Math.min(refocus.current, buttons.length - 1)];
    refocus.current = undefined;
    next?.focus();
  }, [held]);
  if (port === undefined || (reports.length === 0 && mine?.cleared !== true)) return null;
  const words = (refusal: HostRefusal): string =>
    refusal.code === "bad-chat" && refusal.refusal?.code === "message-unknown"
      ? t("chatScreen.reported.gone")
      : (hostRefusalText({ ...refusal, online: true }) ?? t("chatScreen.notSent"));
  const say = (problem: string | undefined): void => {
    setHeld((now) => ({
      cleared: now?.cleared === true,
      port,
      reports: now?.port === port ? now.reports : [],
      ...(problem === undefined ? {} : { problem })
    }));
  };
  const clear = (handle: string, index: number): void => {
    say(undefined);
    latest.current += 1;
    port.clear(handle).then(
      (reply) => {
        if (!alive.current) return;
        if (reply.ok) {
          latest.current += 1;
          refocus.current = index;
          setHeld((now) => ({
            cleared: true,
            port,
            reports: (now?.port === port ? now.reports : []).filter((report) => report.handle !== handle)
          }));
        } else {
          say(words(reply.refusal));
          reload();
        }
      },
      () => {
        if (alive.current) say(t("chatScreen.notSent"));
      }
    );
  };
  return (
    <section aria-labelledby="dip-reported" className="dip-section chat-host-reports">
      <h3 id="dip-reported" ref={heading} tabIndex={-1}>
        {t("chatScreen.reported.heading")}
      </h3>
      {mine?.problem === undefined ? null : (
        <p className="dip-refusal" role="alert">
          {mine.problem}
        </p>
      )}
      {reports.length === 0 ? <p className="dip-note">{t("chatScreen.reported.none")}</p> : null}
      <ul className="dip-rows" ref={list}>
        {reports.map((report, index) => {
          const { by, channel, id, reason } = report;
          const full = channel !== undefined && id !== undefined && by !== undefined && reason !== undefined;
          const place = { count: reports.length, n: index + 1 };
          return (
            <li className="chat-reported-row" key={report.handle}>
              <span className="dip-row-text">
                {full
                  ? t("chatScreen.reported.full", {
                      name: sideName(scenario, by),
                      reason: t(`chatScreen.reason.${reportReasons.includes(reason) ? reason : fallback}`),
                      turn: report.turn,
                      where: t(channel === "table" ? "chatScreen.reported.table" : "chatScreen.reported.other")
                    })
                  : t("chatScreen.reported.hidden", { turn: report.turn })}
              </span>
              {full ? (
                <button
                  aria-label={t("chatScreen.reported.showLabel", place)}
                  className="dip-button"
                  data-quiet
                  data-show={id}
                  onClick={() => {
                    dispatch(messageJumpAsked({ channel, id }));
                  }}
                  type="button"
                >
                  {t("chatScreen.reported.show")}
                </button>
              ) : null}
              <button
                aria-label={t("chatScreen.reported.clearLabel", { ...place, turn: report.turn })}
                className="dip-button"
                data-clear
                data-quiet
                onClick={() => {
                  clear(report.handle, index);
                }}
                type="button"
              >
                {t("chatScreen.reported.clear")}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
