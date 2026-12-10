import type { JSX } from "react";
import type { DiplomacyPlace } from "../../../state/uiSlice";
import { ChannelView } from "./Channel";
import { GroupList, NewGroup } from "./Groups";

/** The talk views of the Diplomacy tab, loaded when one is first opened (their words with them). */
export default function ChatPlace({
  place
}: {
  readonly place: Extract<DiplomacyPlace, { readonly view: "channel" | "groups" | "new-group" }>;
}): JSX.Element {
  return place.view === "channel" ? (
    <ChannelView id={place.id} key={place.id} />
  ) : place.view === "groups" ? (
    <GroupList />
  ) : (
    <NewGroup />
  );
}
