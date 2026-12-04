import { type JSX, useEffect, useRef, useState } from "react";
import { requireFaction } from "../../../engine/lookup";
import type { FactionId } from "../../../engine/types";
import { useT } from "../../../i18n/useT";
import "../../../i18n/en/chatScreen";
import { chatRefusalText } from "../../../presentation/chat";
import { hostRefusalText } from "../../../presentation/hostRefusals";
import { useDiplomacy, useHeadingFocus } from "../context";
import { openChannel, openGroups, openList, openNewGroup } from "../nav";
import { groupsOf, othersIn, voicesOf } from "./model";
import { SidePick } from "./Pick";
import { clearTurned, useTalk, useTurned } from "./talk";
import { Unread, useUnread } from "./Entries";

/** Your groups, and the way to start one. */
export function GroupList(): JSX.Element {
  const t = useT();
  const { act, scenario, state, viewer } = useDiplomacy();
  const heading = useHeadingFocus<HTMLHeadingElement>();
  const groups = groupsOf(state);
  return (
    <div className="dip chat">
      <button className="dip-back" onClick={() => { openList(); }} type="button">{t("chatScreen.back")}</button>
      <h3 ref={heading} tabIndex={-1}>{t("chatScreen.groupsTitle")}</h3>
      {act ? <button className="dip-button" data-main data-new-group onClick={() => { openNewGroup(); }} type="button">{t("chatScreen.newGroup")}</button> : null}
      {groups.length === 0 ? <p className="dip-note">{t("chatScreen.noGroups")}</p> : (
        <ul className="dip-rows">
          {groups.map((group) => {
            const names = othersIn(scenario, group, viewer).map((id) => requireFaction(scenario, id).name).join(", ");
            return <li key={group.id}><GroupRow id={group.id} names={names} /></li>;
          })}
        </ul>
      )}
    </div>
  );
}

function GroupRow({ id, names }: { readonly id: string; readonly names: string }): JSX.Element {
  const t = useT();
  const unread = useUnread(id);
  return (
    <button aria-label={`${t("chatScreen.groupRow", { members: names })}${unread > 0 ? ` ${t("chatScreen.unread")}` : ""}`} className="dip-row chat-group-row" data-group onClick={() => { openChannel(id); }} type="button">
      <span className="dip-row-text"><span className="dip-row-name">{t("chatScreen.groupRow", { members: names })}</span></span>
      <Unread show={unread > 0} />
    </button>
  );
}

/** Choose the sides to join you, from the list the treaty builder uses; the name is the members. */
export function NewGroup(): JSX.Element {
  const t = useT();
  const talk = useTalk();
  const turned = useTurned();
  const { act, scenario, state, viewer } = useDiplomacy();
  const heading = useHeadingFocus<HTMLHeadingElement>();
  const { limits } = voicesOf(scenario);
  const [picked, setPicked] = useState<readonly FactionId[]>([]);
  const waiting = useRef(false);
  const before = useRef(groupsOf(state).length);
  useEffect(() => { clearTurned(); }, []);
  // The host made the group: it is the conversation now.
  const groups = groupsOf(state);
  useEffect(() => {
    if (!waiting.current || groups.length <= before.current) return;
    waiting.current = false;
    const made = groups.at(-1);
    if (made !== undefined) openChannel(made.id);
  }, [groups]);
  useEffect(() => { if (turned !== undefined) waiting.current = false; }, [turned]);
  const min = limits.groupMin - 1;
  const max = limits.groupMax - 1;
  const toggle = (id: FactionId): void => { clearTurned(); setPicked((now) => (now.includes(id) ? now.filter((other) => other !== id) : now.length >= max ? now : [...now, id])); };
  const ready = act && picked.length >= min && picked.length <= max;
  const start = (): void => {
    waiting.current = true;
    before.current = groups.length;
    talk({ kind: "chat-open-group", members: [viewer, ...picked] });
  };
  return (
    <div className="dip chat">
      <button className="dip-back" onClick={() => { openGroups(); }} type="button">{t("chatScreen.cancel")}</button>
      <h3 ref={heading} tabIndex={-1}>{t("chatScreen.newGroupTitle")}</h3>
      <p className="dip-note">{min === max ? t("chatScreen.newGroupExact", { count: min }) : t("chatScreen.newGroupRange", { max, min })}</p>
      {act ? null : <p className="chat-closed" role="status">{`${hostRefusalText({ code: "turn-ended" }) ?? ""} ${t("chatScreen.nextTurn")}`}</p>}
      <SidePick from={scenario.factions.filter((faction) => faction.id !== viewer)} many onPick={toggle} picked={new Set(picked)} />
      <p aria-live="polite" className="dip-note" role="status">{t("chatScreen.chosenCount", { count: picked.length })}</p>
      {turned?.kind === "chat" ? <p className="dip-refusal" role="alert">{chatRefusalText({ code: turned.code })}</p> : null}
      <button className="dip-button" data-main data-start disabled={!ready} onClick={start} type="button">{t("chatScreen.startGroup")}</button>
    </div>
  );
}
