import type { JSX } from "react";
import { useRegistry } from "../../hooks";
import "../../i18n/en/home";
import { useT } from "../../i18n/useT";

/** Settings' map sources, one section per scenario. It loads with the game (the scenarios' names and credits are theirs), so it joins the screen a moment after it opens, below everything else. */
export default function ScenarioSources(): JSX.Element {
  const t = useT();
  const registry = useRegistry();
  return (
    <>
      {registry.list().map((summary) => (
        <section className="settings-section" aria-label={t("home.settingsScreen.sources", { scenario: summary.name })} key={summary.id}>
          <h2>{t("home.settingsScreen.mapSources", { scenario: summary.name })}</h2>
          <ul className="plain-list">
            {registry.require(summary.id).map.attribution.map((entry) => (
              <li key={entry.text}>
                {entry.text}
                {entry.url === undefined ? null : <> <a href={entry.url} rel="noreferrer" target="_blank">{t("home.settingsScreen.source")}</a></>}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}
