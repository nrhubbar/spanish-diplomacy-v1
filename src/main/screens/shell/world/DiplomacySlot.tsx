import type { JSX } from "react";
import DiplomacyScreen from "../../diplomacy/DiplomacyScreen";
import type { WorldSlotProps } from "../WorldTabs";

/** The Diplomacy tab's slot, loaded on first use: the Diplomacy screen (`screens/diplomacy/`). */
export default function DiplomacySlot(props: WorldSlotProps): JSX.Element {
  return <DiplomacyScreen {...props} />;
}
