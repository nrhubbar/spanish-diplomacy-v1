import type { JSX } from "react";
import type { MessageKey } from "../i18n";
import "../i18n/en/home";
import { useT } from "../i18n/useT";

/** How to move around the map. The one source for Settings and the Briefing. */
const mapControlHints: readonly MessageKey[] = ["home.mapHelp.pan", "home.mapHelp.zoom", "home.mapHelp.open"];

export function MapControlsHelp(): JSX.Element {
  const t = useT();
  return (
    <ul className="plain-list">
      {mapControlHints.map((hint) => (
        <li key={hint}>{t(hint)}</li>
      ))}
    </ul>
  );
}
