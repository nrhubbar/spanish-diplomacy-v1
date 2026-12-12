import type { DraftBody, FactionId } from "../engine/types";
import type { Advice, AskerAdvice } from "../game/advice";
import type { ChatCommand, GameTalk, HostAnswer, HostReport, OnlineRefusal } from "../game/client";
import type { PlayerCommand } from "../game/types";
import { named, quiet, type Core, type Held } from "./core";
import type { Outcome } from "./transport";
import type { Viewer } from "./view";
import { chatOf, chatOrNothing, reportsOf, type ChatSeen } from "./wire";

/**
 * Talk, treaties and advice in the open game. Each is safe to send again (the transport sends
 * again only after a busy or lost reply): a say, an ask or a new draft carries one request id for
 * all its tries, so a lost reply posts once; an amendment or a mark that already landed is answered
 * as done by the server. On success the game is read again, so the board shows what the server holds.
 */

/** What the server answers a talk command with. */
export interface ChatSent {
  /** `chat-open-group`: the group opened, or the one that already had these members. */
  readonly channel?: string;
  /** The seat's own talk as it now reads. */
  readonly chat: ChatSeen;
}

/** One seat's talk as the server holds it now, and for the host the reports waiting. */
export interface ChatRead {
  readonly chat: ChatSeen;
  readonly reports: readonly HostReport[];
}

/** Talk in the open game. Every call is for the game that is open, and asks the server: it never reads or writes a local copy. */
export interface RemoteTalk extends GameTalk {
  /** Reads the talk again from the server (for the seat named, else the one seat the player holds or the seat the open game was opened as). Absent chat: `chat.channels` is empty. */
  readonly read: (factionId?: FactionId) => Promise<HostAnswer<ChatRead>>;
  readonly send: (command: ChatCommand) => Promise<HostAnswer<ChatSent>>;
}

export type TreatyCommand = Extract<
  PlayerCommand,
  { kind: "abandon-treaty" | "draft-treaty" | "end-agreement" | "mark-treaty" | "war-case" }
>;

export interface Talk {
  readonly advise: (asker: FactionId, body: DraftBody) => Promise<Advice>;
  readonly chat: RemoteTalk;
  /** A talk command played from a screen's `send`: a refusal comes back as an event, as every command's does. */
  readonly talkFrom: (current: Held, command: ChatCommand) => Promise<void>;
  readonly treaty: (current: Held, command: TreatyCommand) => Promise<void>;
}

type Refused = Extract<Outcome<unknown>, { ok: false }>;

/** A refused talk call as the local game words it: the engine's reason, or the online code. */
const talkRefusal = (outcome: Refused): HostAnswer<never> => ({
  ok: false,
  refusal: outcome.badChat === undefined ? outcome.refusal : { code: "bad-chat", refusal: outcome.badChat }
});

/** A refused ask for advice as the screens take it: the engine's own reasons pass through; an online reason (the network, a stopped game) is "not right now". */
function adviceRefusal(outcome: Refused): Advice {
  if (outcome.badTreaty !== undefined) return { ok: false, refusal: outcome.badTreaty };
  const { code } = outcome.refusal;
  return { ok: false, refusal: { code: code === "turn-ended" || code === "not-your-seat" ? code : "unavailable" } };
}

const noGame = { ok: false, refusal: { code: "unknown-game" } } as const;

export function createTalk(core: Core, viewer: () => Viewer): Talk {
  const { held, transport } = core;

  /** A request id for one new thing, made once and sent again with every retry of it: the server makes one per id. */
  const requestId = (): string =>
    Array.from({ length: 4 }, () => Math.floor(core.random() * 2 ** 32).toString(36)).join("");

  function sendTreaty(current: Held, command: TreatyCommand) {
    const seat = { factionId: command.factionId, gameId: current.game.gameId, turnNumber: command.turnNumber };
    switch (command.kind) {
      case "draft-treaty":
        return command.draftId === undefined
          ? transport.call("CreateDraft", { ...seat, body: command.body, requestId: requestId() })
          : transport.call("AmendDraft", {
              ...seat,
              body: command.body,
              draftId: command.draftId,
              revision: command.revision ?? 0
            });
      case "mark-treaty":
        return transport.call("MarkDraft", {
          ...seat,
          draftId: command.draftId,
          mark: command.mark,
          revision: command.revision
        });
      case "abandon-treaty":
        return transport.call("AbandonDraft", { ...seat, draftId: command.draftId });
      case "end-agreement":
        return transport.call("EndAgreement", {
          ...seat,
          agreementId: command.agreementId,
          how: command.how,
          ...(command.undo === true ? { undo: true as const } : {})
        });
      case "war-case":
        return transport.call("SetWarCase", {
          ...seat,
          against: command.against,
          ...(command.drop === true ? { drop: true as const } : {}),
          ...(command.undo === true ? { undo: true as const } : {})
        });
    }
  }

  async function treaty(current: Held, command: TreatyCommand): Promise<void> {
    const outcome = await sendTreaty(current, command);
    // The first try of an abandon (or of the mark that abandons it for every party) may have landed and removed the draft: that is done.
    const abandons =
      command.kind === "abandon-treaty" || (command.kind === "mark-treaty" && command.mark === "abandoned");
    const done = !outcome.ok && outcome.retried === true && abandons && outcome.badTreaty?.code === "draft-unknown";
    if (!outcome.ok && !done) {
      await viewer().refused(outcome, command.turnNumber);
      return;
    }
    await viewer().look(true);
  }

  function sendTalk(current: Held, command: ChatCommand) {
    const seat = { factionId: command.factionId, gameId: current.game.gameId, turnNumber: command.turnNumber };
    const to = command.kind === "chat-say" || command.kind === "chat-ask" ? command.to : undefined;
    const addressed = to === undefined ? {} : { to };
    switch (command.kind) {
      case "chat-say":
        return transport.call("ChatSay", {
          ...seat,
          ...addressed,
          channel: command.channel,
          requestId: requestId(),
          text: command.text
        });
      case "chat-ask":
        return transport.call("ChatAsk", {
          ...seat,
          ...addressed,
          channel: command.channel,
          intent: command.intent,
          requestId: requestId(),
          ...(command.subject === undefined ? {} : { subject: command.subject })
        });
      case "chat-open-group":
        return transport.call("ChatOpenGroup", { ...seat, members: command.members });
      case "chat-mute":
        return transport.call("ChatMute", {
          ...seat,
          target: command.target,
          ...(command.undo === true ? { undo: true as const } : {})
        });
      case "chat-report":
        return transport.call("ChatReport", {
          ...seat,
          channel: command.channel,
          id: command.id,
          reason: command.reason
        });
    }
  }

  async function talk(current: Held, command: ChatCommand): Promise<HostAnswer<ChatSent>> {
    const outcome = await sendTalk(current, command);
    if (!outcome.ok) return talkRefusal(outcome);
    await viewer().look(true);
    const { channel, chat: seen } = outcome.value;
    return { ok: true, value: { chat: chatOf(seen), ...(channel === undefined ? {} : { channel }) } };
  }

  async function talkFrom(current: Held, command: ChatCommand): Promise<void> {
    const result = await talk(current, command);
    if (result.ok || current !== held()) return;
    const { refusal } = result;
    if (refusal.code === "bad-chat") core.emit({ kind: "refused", refusal, turnNumber: command.turnNumber });
    else if (!quiet.has(refusal.code)) core.refuse(refusal as OnlineRefusal, command.turnNumber);
  }

  /** Runs an ask for the open game in the queue, after the commands sent before it. */
  const forOpenGame = <T>(ask: (current: Held) => Promise<HostAnswer<T>>): Promise<HostAnswer<T>> =>
    core.enqueue(async () => {
      const current = held();
      return current === undefined ? noGame : ask(current);
    });

  async function read(current: Held, factionId: FactionId | undefined): Promise<HostAnswer<ChatRead>> {
    const seat = factionId === undefined ? named(current.game, current.opened) : { factionId };
    const outcome = await transport.call("GetGame", { gameId: current.game.gameId, ...seat });
    if (!outcome.ok) return { ok: false, refusal: outcome.refusal };
    const { game } = outcome.value;
    if (game === undefined) return { ok: false, refusal: { code: "bad-response" } };
    const chat = chatOrNothing(game.chat) ?? { channels: [], mutes: [], reports: [] };
    return { ok: true, value: { chat, reports: reportsOf(game.chatReports ?? []) } };
  }

  async function clearReport(current: Held, handle: string): Promise<HostAnswer<readonly HostReport[]>> {
    const outcome = await transport.call("ChatClearReport", { gameId: current.game.gameId, handle });
    if (!outcome.ok) return talkRefusal(outcome);
    await viewer().look(true);
    return { ok: true, value: reportsOf(outcome.value.reports) };
  }

  const chat: RemoteTalk = {
    clearReport: (handle) => forOpenGame((current) => clearReport(current, handle)),
    read: (factionId) => forOpenGame((current) => read(current, factionId)),
    reports: async (factionId) => {
      const answer = await chat.read(factionId);
      return answer.ok ? { ok: true, value: answer.value.reports } : answer;
    },
    send: (command) => forOpenGame((current) => talk(current, command))
  };

  async function advise(asker: FactionId, body: DraftBody): Promise<Advice> {
    const answer = await forOpenGame(async (current): Promise<HostAnswer<Advice>> => {
      const { gameId, turnNumber } = current.game;
      const outcome = await transport.call("AdviseTreaty", { body, factionId: asker, gameId, turnNumber });
      return {
        ok: true,
        value: outcome.ok
          ? { advice: outcome.value.advice as unknown as readonly AskerAdvice[], ok: true }
          : adviceRefusal(outcome)
      };
    });
    return answer.ok ? answer.value : { ok: false, refusal: { code: "unavailable" } };
  }

  return { advise, chat, talkFrom, treaty };
}
