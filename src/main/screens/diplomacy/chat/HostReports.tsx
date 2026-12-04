import { type JSX, useCallback, useEffect, useState } from "react";
import { useT } from "../../../i18n/useT";
import "../../../i18n/en/chatScreen";
import { hostRefusalText } from "../../../presentation/hostRefusals";
import type { HostReport } from "../../../remote/wire";
import { useDiplomacy } from "../context";
import { sideName } from "../words";
import { jumpTo } from "./jump";
import { type HostRefusal, useChatPort } from "./port";

/**
 * What the host reads of reported messages, on the Diplomacy tab: nothing at all unless the host
 * has some to read. Full details (who, where, why) only come for a conversation the host's own seat
 * is in; the rest are a turn and a Clear. Local games have no host in this sense and show nothing.
 */
export function HostReports(): JSX.Element | null {
  const t = useT();
  const port = useChatPort()?.host;
  const { scenario, state } = useDiplomacy();
  const [reports, setReports] = useState<readonly HostReport[]>([]);
  const [problem, setProblem] = useState<string | undefined>(undefined);
  const turn = state.turnNumber;
  const reload = useCallback(() => {
    if (port === undefined) return () => undefined;
    let current = true;
    port.reports().then((found) => { if (current && found !== undefined) setReports(found); }, () => undefined);
    return () => { current = false; };
  }, [port]);
  useEffect(() => reload(), [reload, turn]);
  if (port === undefined || reports.length === 0) return null;
  const words = (refusal: HostRefusal): string => (refusal.code === "bad-chat" && refusal.refusal?.code === "message-unknown" ? t("chatScreen.reported.gone") : hostRefusalText({ ...refusal, online: true }) ?? t("chatScreen.notSent"));
  const clear = (handle: string): void => {
    setProblem(undefined);
    port.clear(handle).then((reply) => {
      if (reply.ok) setReports((now) => now.filter((report) => report.handle !== handle));
      else { setProblem(words(reply.refusal)); reload(); }
    }, () => { setProblem(t("chatScreen.notSent")); });
  };
  return (
    <section aria-labelledby="dip-reported" className="dip-section chat-host-reports">
      <h3 id="dip-reported">{t("chatScreen.reported.heading")}</h3>
      {problem === undefined ? null : <p className="dip-refusal" role="alert">{problem}</p>}
      <ul className="dip-rows">
        {reports.map((report) => (
          <li className="chat-reported-row" key={report.handle}>
            <span className="dip-row-text">
              {report.channel !== undefined && report.by !== undefined && report.reason !== undefined
                ? t("chatScreen.reported.full", { name: sideName(scenario, report.by), reason: t(`chatScreen.reason.${report.reason}`), turn: report.turn, where: t(report.channel === "table" ? "chatScreen.reported.table" : "chatScreen.reported.other") })
                : t("chatScreen.reported.hidden", { turn: report.turn })}
            </span>
            {report.channel === undefined || report.id === undefined ? null : <ShowButton channel={report.channel} id={report.id} />}
            <button aria-label={t("chatScreen.reported.clearLabel", { turn: report.turn })} className="dip-button" data-quiet onClick={() => { clear(report.handle); }} type="button">{t("chatScreen.reported.clear")}</button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Opens the conversation the report is in, at the message. */
function ShowButton({ channel, id }: { readonly channel: string; readonly id: string }): JSX.Element {
  const t = useT();
  return <button className="dip-button" data-quiet data-show={id} onClick={() => { jumpTo(channel, id); }} type="button">{t("chatScreen.reported.show")}</button>;
}
