import { type SyntheticEvent, type JSX, useEffect, useRef, useState } from "react";
import { requireFaction } from "../../../engine/lookup";
import type { ChatChannel, ChatIntent, FactionId } from "../../../engine/types";
import { useT } from "../../../i18n/useT";
import "../../../i18n/en/chatScreen";
import { askText, chatRefusalText } from "../../../presentation/diplomacy/chat";
import { hostRefusalText } from "../../../presentation/words/hostRefusals";
import { useDiplomacy } from "../context";
import { sideName } from "../../../presentation/screens/diplomacy/words";
import { voicesOf } from "../../../presentation/screens/diplomacy/chat";
import { SidePick } from "./Pick";
import { hasWritten, noteWritten, shutFor, useTalk, useTurned } from "./talk";

/** The questions asked of a computer about you or about no one: one tap each. */
const plain: readonly ChatIntent[] = ["pact", "attack", "keep", "take", "why", "fear", "want", "friend"];
/** The questions that name another side. */
const aboutOther = ["attack", "keep", "join"] as const;
type About = (typeof aboutOther)[number];
const otherLabels = {
  attack: "chatScreen.questionAttackOther",
  join: "chatScreen.questionJoinOther",
  keep: "chatScreen.questionKeepOther"
} as const satisfies Record<About, string>;

type Step =
  | { readonly step: "closed" }
  /** Choosing which computer at the table or in a group. */
  | { readonly step: "whom" }
  | { readonly step: "list"; readonly to: FactionId }
  | { readonly step: "other"; readonly to: FactionId }
  | { readonly about: About; readonly step: "side"; readonly to: FactionId };

interface ComposerProps {
  readonly channel: ChatChannel;
  /** Computers that can be asked here: the other side of a pair, or those at the table or in the group. */
  readonly askable: readonly FactionId[];
}

/**
 * Two parts. Ask opens the fixed list of questions (a button each, not typing); the free text says
 * what it is: a person reads it, a computer may only acknowledge it. Nothing shows as sent until the
 * host has taken it; a refusal is said in the engine's words, and when talk is closed the controls
 * are off and the reason is on the screen.
 */
export function Composer({ askable, channel }: ComposerProps): JSX.Element {
  const t = useT();
  const talk = useTalk();
  const turned = useTurned();
  const { act, scenario, state, viewer } = useDiplomacy();
  const rules = voicesOf(scenario);
  const [text, setText] = useState("");
  const [flow, setFlow] = useState<Step>({ step: "closed" });
  const [noted, setNoted] = useState(hasWritten);
  const pending = useRef<"ask" | "say" | undefined>(undefined);
  const input = useRef<HTMLInputElement>(null);
  const askButton = useRef<HTMLButtonElement>(null);
  const shut = shutFor(turned, channel.id, state.turnNumber);
  // When talk is closed the host's own words say why, and when it opens again.
  const closed = !act
    ? `${hostRefusalText({ code: "turn-ended" }) ?? ""} ${t("chatScreen.nextTurn")}`
    : shut === undefined
      ? undefined
      : `${chatRefusalText({ code: shut })} ${t("chatScreen.nextTurn")}`;
  const off = closed !== undefined;
  const pair = channel.kind === "pair";
  const other = pair ? channel.members.find((member) => member !== viewer) : undefined;

  // The host took the message: now it shows, the box empties and the keyboard returns to where it was.
  const next = useRef(channel.next);
  useEffect(() => {
    if (channel.next === next.current) return;
    next.current = channel.next;
    if (pending.current === undefined) return;
    noteWritten();
    setNoted(true);
    if (pending.current === "say") {
      setText("");
      input.current?.focus();
    } else askButton.current?.focus();
    pending.current = undefined;
  }, [channel.next]);
  // A refusal ends the wait: the text stays, and the engine's words say why.
  useEffect(() => {
    if (turned !== undefined) pending.current = undefined;
  }, [turned]);

  const say = (event: SyntheticEvent): void => {
    event.preventDefault();
    const trimmed = text.trim();
    if (trimmed === "" || off) return;
    pending.current = "say";
    talk({ channel: channel.id, kind: "chat-say", text: trimmed, ...(other === undefined ? {} : { to: other }) });
  };
  const ask = (to: FactionId, intent: ChatIntent, subject?: FactionId): void => {
    pending.current = "ask";
    setFlow({ step: "closed" });
    talk({ channel: channel.id, intent, kind: "chat-ask", ...(subject === undefined ? {} : { subject }), to });
  };
  const question = (intent: ChatIntent, subject?: FactionId): string =>
    askText(scenario, { intent, ...(subject === undefined ? {} : { subject }) }, viewer, viewer);
  const open = (): void => {
    if (flow.step !== "closed") {
      setFlow({ step: "closed" });
      return;
    }
    const [only] = askable;
    setFlow(askable.length === 1 && only !== undefined ? { step: "list", to: only } : { step: "whom" });
  };
  const toName = (id: FactionId): string => sideName(scenario, id);
  const noAsk = askable.length === 0 ? t(pair ? "chatScreen.personNote" : "chatScreen.noOneToAsk") : undefined;
  const here = turned?.kind === "chat" && (turned.channel === undefined || turned.channel === channel.id);
  const refusal =
    off || turned === undefined
      ? undefined
      : turned.kind === "other"
        ? turned.text
        : turned.kind === "ended"
          ? hostRefusalText({ code: "turn-ended" })
          : here
            ? chatRefusalText({ code: turned.code })
            : undefined;
  return (
    <div className="chat-composer">
      {noted ? null : (
        <p className="chat-first" role="note">
          {t("chatScreen.firstNote")}
        </p>
      )}
      {closed === undefined ? null : (
        <p className="chat-closed" role="status">
          {closed}
        </p>
      )}
      {refusal === undefined ? null : (
        <p className="dip-refusal" role="alert">
          {refusal}
        </p>
      )}
      {askable.length > 0 ? (
        <button
          aria-expanded={flow.step !== "closed"}
          className="dip-button"
          data-ask
          data-main
          disabled={off}
          onClick={open}
          ref={askButton}
          type="button"
        >
          {t("chatScreen.ask")}
        </button>
      ) : null}
      {noAsk === undefined || !pair ? null : <p className="dip-note">{noAsk}</p>}
      {flow.step === "whom" ? (
        <section aria-labelledby="chat-whom" className="chat-questions">
          <h4 id="chat-whom">{t("chatScreen.askWho")}</h4>
          <SidePick
            from={askable.map((id) => requireFaction(scenario, id))}
            onPick={(id) => {
              setFlow({ step: "list", to: id });
            }}
          />
        </section>
      ) : null}
      {flow.step === "list" ? (
        <section aria-labelledby="chat-asking" className="chat-questions">
          <h4 id="chat-asking">{t("chatScreen.askTitle", { name: toName(flow.to) })}</h4>
          <ul className="dip-rows">
            {plain.map((intent) => (
              <li key={intent}>
                <button
                  aria-label={t("chatScreen.askLabel", { name: toName(flow.to), question: question(intent) })}
                  className="dip-button chat-question"
                  data-intent={intent}
                  onClick={() => {
                    ask(flow.to, intent);
                  }}
                  type="button"
                >
                  {question(intent)}
                </button>
              </li>
            ))}
            <li>
              <button
                className="dip-button chat-question"
                data-intent="other"
                data-quiet
                onClick={() => {
                  setFlow({ step: "other", to: flow.to });
                }}
                type="button"
              >
                {t("chatScreen.aboutOther")}
              </button>
            </li>
          </ul>
        </section>
      ) : null}
      {flow.step === "other" ? (
        <section aria-labelledby="chat-asking" className="chat-questions">
          <h4 id="chat-asking">{t("chatScreen.aboutOther")}</h4>
          <ul className="dip-rows">
            {aboutOther.map((about) => (
              <li key={about}>
                <button
                  aria-label={t("chatScreen.askLabel", { name: toName(flow.to), question: t(otherLabels[about]) })}
                  className="dip-button chat-question"
                  data-intent={about}
                  onClick={() => {
                    setFlow({ about, step: "side", to: flow.to });
                  }}
                  type="button"
                >
                  {t(otherLabels[about])}
                </button>
              </li>
            ))}
            <li>
              <button
                className="dip-button chat-question"
                data-quiet
                onClick={() => {
                  setFlow({ step: "list", to: flow.to });
                }}
                type="button"
              >
                {t("chatScreen.pickBack")}
              </button>
            </li>
          </ul>
        </section>
      ) : null}
      {flow.step === "side" ? (
        <section aria-labelledby="chat-about" className="chat-questions">
          <h4 id="chat-about">{t(flow.about === "join" ? "chatScreen.joinAgainst" : "chatScreen.about")}</h4>
          <SidePick
            from={scenario.factions.filter((faction) => faction.id !== viewer && faction.id !== flow.to)}
            onPick={(id) => {
              ask(flow.to, flow.about, id);
            }}
          />
          <button
            className="dip-button"
            data-quiet
            onClick={() => {
              setFlow({ step: "other", to: flow.to });
            }}
            type="button"
          >
            {t("chatScreen.pickBack")}
          </button>
        </section>
      ) : null}
      {
        <form className="chat-write" onSubmit={say}>
          <label className="chat-write-label" htmlFor="chat-text">
            {t("chatScreen.composerLabel")}
          </label>
          <div className="chat-write-row">
            <input
              autoComplete="off"
              disabled={off}
              id="chat-text"
              maxLength={rules.limits.textMax}
              onChange={(event) => {
                setText(event.currentTarget.value);
              }}
              ref={input}
              type="text"
              value={text}
            />
            <button className="dip-button" data-main disabled={off || text.trim() === ""} type="submit">
              {t("chatScreen.send")}
            </button>
          </div>
          <p aria-live="off" className="chat-count">
            {t("chatScreen.limit", { count: text.length, max: rules.limits.textMax })}
          </p>
        </form>
      }
    </div>
  );
}
