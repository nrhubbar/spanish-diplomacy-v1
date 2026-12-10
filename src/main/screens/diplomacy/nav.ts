import type { FactionId } from "../../engine/types";
import { diplomacyOpened } from "../../state/uiSlice";

/**
 * Where the Diplomacy tab goes: actions for the `ui` slice, so a line of the turn report can open
 * a side's card or a conversation as the tab's own buttons do (`dispatch(openSide(id))`).
 */
export const openSide = (id: FactionId) => diplomacyOpened({ id, view: "side" });
export const openDraft = (id: string) => diplomacyOpened({ id, view: "draft" });
export const openChannel = (id: string) => diplomacyOpened({ id, view: "channel" });
export const openGroups = () => diplomacyOpened({ view: "groups" });
export const openNewGroup = () => diplomacyOpened({ view: "new-group" });
export const openList = (note?: "sent") =>
  diplomacyOpened(note === undefined ? { view: "list" } : { note, view: "list" });
/** A conversation from a report line: the table, a pair by its id, or the list of groups. */
export const openTalk = (target: string) => (target === "groups" ? openGroups() : openChannel(target));
