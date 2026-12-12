import { type JSX, useState } from "react";
import { Flag } from "../../../components/Flag";
import { reportReasons, type ChatMessage, type FactionId, type ReportReason } from "../../../engine/types";
import { requireFaction } from "../../../engine/lookup";
import { useT } from "../../../i18n/useT";
import "../../../i18n/en/chatScreen";
import "../../../i18n/en/online";
import { playerOf } from "../../../presentation/screens/online/names";
import { messageText } from "../../../presentation/diplomacy/chat";
import { Byline } from "../../online/Byline";
import { useOnline } from "../../online/OnlineContext";
import { useDiplomacy } from "../context";
import { useTalk } from "./talk";

interface MessageProps {
  readonly channel: string;
  readonly message: ChatMessage;
  /** Whether the message was reported by this seat. */
  readonly reported: boolean;
}

/** One message: who said it (flag and name), what, and, for another person's, the mute and report menu. A computer's has none. */
export function Message({ channel, message, reported }: MessageProps): JSX.Element {
  const t = useT();
  const talk = useTalk();
  const { assignments, scenario, viewer } = useDiplomacy();
  const { game: online } = useOnline();
  const [menu, setMenu] = useState<"closed" | "options" | "reasons">("closed");
  const author = requireFaction(scenario, message.author);
  const own = message.author === viewer;
  const person = !own && assignments[message.author] !== "computer";
  const body = message.body;
  const to = typeof body === "string" || "variant" in body || body.to === undefined ? undefined : body.to;
  const from = own
    ? to === undefined || channel.startsWith("pair:")
      ? t("chatScreen.you")
      : t("chatScreen.youTo", { name: requireFaction(scenario, to).name })
    : author.name;
  // In an online game a person is shown by the name they chose, and a computer's faction says so.
  const who = own ? ({ kind: "unknown" } as const) : playerOf(online, message.author);
  const shown =
    who.kind === "person" ? (
      <Byline faction={author} name={who.name} />
    ) : who.kind === "computer" ? (
      t("online.name.computer", { faction: author.name })
    ) : (
      from
    );
  const closeMenu = (): void => {
    setMenu("closed");
  };
  return (
    <li className="chat-msg" data-author={message.author} data-id={message.id} data-kind={message.kind} data-own={own}>
      <p className="chat-from">
        {own || who.kind === "person" ? null : <Flag faction={author} />}
        <span className="chat-from-name">{shown}</span>
        {person ? (
          <button
            aria-expanded={menu !== "closed"}
            aria-label={t("chatScreen.moreLabel", { name: author.name })}
            className="chat-more"
            data-more={message.id}
            onClick={() => {
              setMenu(menu === "closed" ? "options" : "closed");
            }}
            type="button"
          >
            {t("chatScreen.more")}
          </button>
        ) : null}
      </p>
      <p className="chat-text">{messageText(scenario, message, viewer, channel)}</p>
      {reported ? (
        <p className="chat-reported" data-for={message.id} role="status" tabIndex={-1}>
          {t("chatScreen.reported")}
        </p>
      ) : null}
      {person && menu === "options" ? (
        <div aria-live="off" className="chat-menu">
          <button
            className="dip-button"
            data-quiet
            onClick={() => {
              closeMenu();
              talk({ kind: "chat-mute", target: message.author });
            }}
            type="button"
          >
            {t("chatScreen.mute", { name: author.name })}
          </button>
          {reported ? null : (
            <button
              className="dip-button"
              data-quiet
              onClick={() => {
                setMenu("reasons");
              }}
              type="button"
            >
              {t("chatScreen.report")}
            </button>
          )}
        </div>
      ) : null}
      {person && menu === "reasons" ? (
        <Reasons
          onCancel={closeMenu}
          onPick={(reason) => {
            closeMenu();
            talk({ channel, id: message.id, kind: "chat-report", reason });
          }}
        />
      ) : null}
    </li>
  );
}

function Reasons({
  onCancel,
  onPick
}: {
  readonly onCancel: () => void;
  readonly onPick: (reason: ReportReason) => void;
}): JSX.Element {
  const t = useT();
  return (
    <div aria-live="off" className="chat-menu" role="group" aria-label={t("chatScreen.reportWhy")}>
      <p className="dip-note">{t("chatScreen.reportWhy")}</p>
      {reportReasons.map((reason) => (
        <button
          className="dip-button"
          data-quiet
          data-reason={reason}
          key={reason}
          onClick={() => {
            onPick(reason);
          }}
          type="button"
        >
          {t(`chatScreen.reason.${reason}`)}
        </button>
      ))}
      <button className="dip-button" data-quiet onClick={onCancel} type="button">
        {t("chatScreen.reportCancel")}
      </button>
    </div>
  );
}

/** A muted person whose messages are hidden from this seat, with the way to show them again. Only the one who muted sees it. */
export function MutedLine({ author }: { readonly author: FactionId }): JSX.Element {
  const t = useT();
  const talk = useTalk();
  const { scenario } = useDiplomacy();
  const { name } = requireFaction(scenario, author);
  return (
    <li className="chat-muted" data-muted={author}>
      <span>{t("chatScreen.muted", { name })}</span>
      <button
        aria-label={t("chatScreen.showMutedLabel", { name })}
        className="dip-button"
        data-quiet
        onClick={() => {
          talk({ kind: "chat-mute", target: author, undo: true });
        }}
        type="button"
      >
        {t("chatScreen.showMuted")}
      </button>
    </li>
  );
}
