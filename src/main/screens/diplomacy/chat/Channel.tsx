import { type JSX, useEffect, useMemo, useRef } from "react";
import { Flag } from "../../../components/Flag";
import { requireFaction } from "../../../engine/lookup";
import type { ChatChannel, ChatMessage, FactionId, TurnOutcome } from "../../../engine/types";
import { useT } from "../../../i18n/useT";
import "../../../i18n/en/chatScreen";
import { outlookText } from "../../../presentation/aiDiplomacy";
import { sentenceName } from "../../../presentation/chat";
import { useDiplomacy, useHeadingFocus } from "../context";
import { openGroups, openList, openSide } from "../nav";
import { trustIn } from "../model";
import { Composer } from "./Composer";
import { Message, MutedLine } from "./Message";
import { bandOf, channelFor, latestIn, otherIn, othersIn, statementChannel, voicesOf } from "./model";
import { missed, shown, wantedIn } from "./jump";
import { markSeen } from "./seen";
import { clearTurned } from "./talk";

const notes = { group: "chatScreen.groupNote", pair: "chatScreen.pairNote", table: "chatScreen.tableNote" } as const;

type Broken = Extract<TurnOutcome, { readonly kind: "statement-broken" }>;

interface Moment {
  readonly broken: readonly Broken[];
  readonly messages: readonly ChatMessage[];
  readonly turn: number;
}

/** The messages grouped by the turn they were said in, with the statements that did not hold put at the end of the turn they were made. */
function byTurn(messages: readonly ChatMessage[], broken: readonly Broken[]): readonly Moment[] {
  const turns = [...new Set([...messages.map((message) => message.turn), ...broken.map((outcome) => outcome.stated)])].sort((a, b) => a - b);
  return turns.map((turn) => ({ broken: broken.filter((outcome) => outcome.stated === turn), messages: messages.filter((message) => message.turn === turn), turn }));
}

/** One conversation: the table, a pair or a group. Newest at the bottom, a small heading for each turn, then the ways to speak. */
export function ChannelView({ id }: { readonly id: string }): JSX.Element {
  const t = useT();
  const { assignments, gameId = "", history = [], scenario, state, viewer } = useDiplomacy();
  const heading = useHeadingFocus<HTMLHeadingElement>();
  const channel = channelFor(scenario, state, id);
  const rules = voicesOf(scenario);
  const latest = latestIn(channel);
  // What is shown here is read: the dot goes, and comes back only for what is said after.
  useEffect(() => { markSeen(`${gameId}|${viewer}`, id, latest); }, [gameId, id, latest, viewer]);
  useEffect(() => { clearTurned(); }, [id]);
  const log = useRef<HTMLDivElement>(null);
  // A host sent here from a report: the message is brought into view and shown for a moment.
  useEffect(() => {
    const wanted = wantedIn(id, gameId, viewer);
    if (wanted === undefined) return;
    const line = [...(log.current?.querySelectorAll<HTMLElement>("[data-id]") ?? [])].find((item) => item.getAttribute("data-id") === wanted);
    if (line === undefined) { missed(); return; }
    shown();
    line.scrollIntoView({ block: "center" });
    line.setAttribute("data-flash", "");
  }, [gameId, id, latest, viewer]);
  const mutes = state.chat?.mutes ?? [];
  const reports = state.chat?.reports ?? [];
  const broken = useMemo(() => history.flatMap((seen) => seen.outcomes).filter((outcome): outcome is Broken => outcome.kind === "statement-broken" && statementChannel(scenario, state, outcome) === id), [history, id, scenario, state]);
  const muted = useRef(mutes.length);
  const mutedLine = useRef<HTMLUListElement>(null);
  // A mute takes the message away: the keyboard goes to the line that says so, with its way back.
  useEffect(() => {
    if (mutes.length > muted.current) mutedLine.current?.querySelector<HTMLElement>("button")?.focus();
    muted.current = mutes.length;
  }, [mutes.length]);
  if (channel === undefined) {
    return (
      <div className="dip">
        <button className="dip-back" onClick={() => { openList(); }} type="button">{t("chatScreen.back")}</button>
        <h3 ref={heading} tabIndex={-1}>{t("chatScreen.gone")}</h3>
      </div>
    );
  }
  const other = channel.kind === "pair" ? otherIn(channel, viewer) : undefined;
  const members = channel.kind === "group" ? othersIn(scenario, channel, viewer) : [];
  const names = members.map((member) => requireFaction(scenario, member).name);
  const computer = (member: FactionId): boolean => assignments[member] === "computer";
  const askable = channel.kind === "pair" ? (other !== undefined && computer(other) ? [other] : []) : (channel.kind === "table" ? scenario.factions.map((faction) => faction.id).filter((member) => member !== viewer) : members).filter(computer);
  const mutedHere = mutes.filter((entry) => channel.kind === "table" || channel.members.includes(entry.author));
  const title = channel.kind === "table" ? t("chatScreen.tableTitle") : channel.kind === "group" ? t("chatScreen.groupTitle", { members: names.join(", ") }) : requireFaction(scenario, other ?? viewer).name;
  const moments = byTurn(channel.messages, broken);
  const trust = other === undefined || !computer(other) ? undefined : bandOf(rules, trustIn(scenario, state, other, viewer));
  const outlook = other === undefined || !computer(other) ? "" : outlookText(scenario, other);
  return (
    <div className="dip chat" data-channel={channel.kind}>
      {channel.kind === "group" ? (
        <button className="dip-back" onClick={() => { openGroups(); }} type="button">{t("chatScreen.backGroups")}</button>
      ) : (
        <button className="dip-back" onClick={() => { if (other === undefined) openList(); else openSide(other); }} type="button">{t(other === undefined ? "chatScreen.back" : "chatScreen.backSide")}</button>
      )}
      <header className="dip-head chat-head">
        <h3 ref={heading} tabIndex={-1}>
          {other === undefined ? title : <span className="dip-side"><Flag faction={requireFaction(scenario, other)} /><span className="dip-side-name">{title}</span></span>}
        </h3>
        {outlook === "" ? null : <p className="chat-outlook">{outlook}</p>}
        {trust === undefined ? null : <p className="chat-trust" data-band={trust}>{t(`chatScreen.trust.${trust}`)}</p>}
        <p className="dip-note">{t(notes[channel.kind])}</p>
      </header>
      <div ref={log} aria-label={t("chatScreen.log")} aria-live="polite" aria-relevant="additions" className="chat-log" role="log">
        {moments.length === 0 ? <p className="dip-note">{t(askable.length > 0 ? "chatScreen.emptyAsk" : "chatScreen.empty")}</p> : null}
        {moments.map((moment) => (
          <section aria-label={t("chatScreen.turn", { turn: moment.turn })} className="chat-turn" key={moment.turn}>
            <h4 className="chat-turn-head">{t("chatScreen.turn", { turn: moment.turn })}</h4>
            <ul className="chat-messages">
              {moment.messages.map((message) => (
                <Message channel={channel.id} key={message.id} message={message} reported={reports.some((entry) => entry.channel === channel.id && entry.id === message.id)} />
              ))}
              {moment.broken.map((outcome) => <BrokenLine channel={channel} key={`${outcome.speaker}-${outcome.intent}-${outcome.side ?? ""}`} outcome={outcome} />)}
            </ul>
          </section>
        ))}
      </div>
      {mutedHere.length === 0 ? null : (
        <ul className="chat-muted-list" ref={mutedLine}>
          {mutedHere.map((entry) => <MutedLine author={entry.author} key={entry.author} />)}
        </ul>
      )}
      <Composer askable={askable} channel={channel} />
    </div>
  );
}

/** A statement a computer made here that did not hold, said as the facts and nothing more. */
function BrokenLine({ channel, outcome }: { readonly channel: ChatChannel; readonly outcome: Broken }): JSX.Element {
  const t = useT();
  const { scenario, viewer } = useDiplomacy();
  const name = (side: FactionId): string => (side === viewer ? t("chatScreen.toYou") : sentenceName(scenario, side));
  const to = t(channel.kind === "table" ? "chatScreen.toTable" : channel.kind === "group" ? "chatScreen.toGroup" : "chatScreen.toYou");
  const key = outcome.intent === "attack" ? (outcome.claim === "yes" ? "chatScreen.brokeAttack" : "chatScreen.brokeNoAttack") : outcome.intent === "join" ? "chatScreen.brokeJoin" : "chatScreen.brokeKeep";
  const speaker = sentenceName(scenario, outcome.speaker).replace(/^./u, (letter) => letter.toUpperCase());
  return <li className="chat-broken" data-broken>{t(key, { side: outcome.side === undefined ? "" : name(outcome.side), speaker, to })}</li>;
}
