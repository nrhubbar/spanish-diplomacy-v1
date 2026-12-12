import { type JSX, type ReactNode, type SyntheticEvent, useEffect, useState } from "react";
import { LucideIcon } from "../../components/icons/lucide";
import { useClick } from "../../components/MenuButton";
import type { FactionDefinition, FactionId } from "../../engine/types";
import type { LobbyMessage, OnlineGame } from "../../game/client";
import "../../i18n/en/online";
import { Byline } from "./Byline";
import { useT } from "../../i18n/useT";
import type { Remote } from "../../remote";
import { Progress } from "./common";
import { useRemoteAction } from "./remoteAction";

/**
 * The table talk of a lobby, read as the side the person holds. It is read again whenever the lobby
 * changes (a push or a version bump), because the lobby's own view carries no chat.
 */
export function useLobbyChat(
  remote: Remote,
  game: OnlineGame | undefined,
  side: FactionId | undefined
): readonly [readonly LobbyMessage[], (lines: readonly LobbyMessage[]) => void] {
  const [messages, setMessages] = useState<readonly LobbyMessage[]>([]);
  const gameId = game?.gameId;
  const version = game?.version;
  useEffect(() => {
    if (gameId === undefined || side === undefined) return undefined;
    let current = true;
    void remote.client.online.lobbyChat(gameId, side).then((answer) => {
      if (current && answer.ok) setMessages(answer.value);
    });
    return () => {
      current = false;
    };
    // `version` is the trigger: the talk is read again whenever the lobby changes.
  }, [gameId, remote, side, version]);
  return [messages, setMessages];
}

/** Who said a line: the name a person chose with their faction's flag, else the faction. */
function speaker(game: OnlineGame, author: FactionId, factions: ReadonlyMap<FactionId, FactionDefinition>): ReactNode {
  const faction = factions.get(author);
  const name = game.seats.find((seat) => seat.factionId === author)?.name;
  if (faction === undefined) return "";
  return name === undefined ? faction.name : <Byline faction={faction} name={name} />;
}

/** The Chat tab: the lines, and a form to say one. A person with no side is asked to take one first. */
export function LobbyChat({
  game,
  limit,
  messages,
  factions,
  onTalk,
  remote,
  side
}: {
  readonly game: OnlineGame;
  /** The scenario's longest line (`rules.limits.textMax`). */
  readonly limit: number;
  readonly messages: readonly LobbyMessage[];
  readonly factions: ReadonlyMap<FactionId, FactionDefinition>;
  readonly onTalk: (lines: readonly LobbyMessage[]) => void;
  readonly remote: Remote;
  readonly side: FactionId | undefined;
}): JSX.Element {
  const t = useT();
  const click = useClick();
  const saying = useRemoteAction();
  const [text, setText] = useState("");
  if (side === undefined) return <p className="screen-copy">{t("online.lobby.chatNoSide")}</p>;
  const sending = saying.busy !== undefined;
  const send = (event: SyntheticEvent): void => {
    event.preventDefault();
    const line = text.trim();
    if (line === "" || sending) return;
    click();
    void saying
      .run(t("online.lobby.chatSending"), () =>
        remote.client.online.sayInLobby(game.gameId, side, game.turnNumber, line)
      )
      .then((lines) => {
        if (lines === undefined) return;
        onTalk(lines);
        setText("");
      });
  };
  return (
    <>
      {messages.length === 0 ? (
        <p className="screen-copy">{t("online.lobby.chatEmpty")}</p>
      ) : (
        <ol aria-live="polite" className="lobby-lines">
          {messages.map((message) => (
            <li key={message.id}>
              <b>{message.mine ? t("online.lobby.you") : speaker(game, message.author, factions)}</b> {message.text}
            </li>
          ))}
        </ol>
      )}
      <form className="lobby-say" onSubmit={send}>
        <input
          aria-label={t("online.lobby.chatPlaceholder")}
          autoComplete="off"
          maxLength={limit}
          onChange={(event) => {
            setText(event.target.value);
          }}
          placeholder={t("online.lobby.chatPlaceholder")}
          type="text"
          value={text}
        />
        <button disabled={text.trim() === "" || sending} type="submit">
          <LucideIcon name="send" />
          {t("online.lobby.chatSend")}
        </button>
      </form>
      <Progress busy={saying.busy} problem={saying.problem} />
    </>
  );
}
