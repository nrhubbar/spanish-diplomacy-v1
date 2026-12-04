import type { JSX } from "react";
import type { Place } from "../nav";
import { ChannelView } from "./Channel";
import { GroupList, NewGroup } from "./Groups";

/** The talk views of the Diplomacy tab, loaded when one is first opened (their words with them). */
export default function ChatPlace({ place }: { readonly place: Extract<Place, { readonly view: "channel" | "groups" | "new-group" }> }): JSX.Element {
  return place.view === "channel" ? <ChannelView id={place.id} key={place.id} /> : place.view === "groups" ? <GroupList /> : <NewGroup />;
}
