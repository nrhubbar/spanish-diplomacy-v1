import type { JSX } from "react";
import ManifestScreen from "../../manifest/ManifestScreen";
import type { WorldSlotProps } from "../WorldTabs";

/** The Manifest tab's slot, loaded on first use: the Manifest screen (`screens/manifest/`). */
export default function ManifestSlot(props: WorldSlotProps): JSX.Element {
  return <ManifestScreen {...props} />;
}
