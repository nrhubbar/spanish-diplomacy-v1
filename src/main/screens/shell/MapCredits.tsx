import type { JSX } from "react";
import { useRegistry } from "../../hooks";
import "../../i18n/en/home";
import { CreditCard } from "./CreditCard";
import { useT } from "../../i18n/useT";

/** The maps' sources: one heading per map, named by the first scenario that uses it. It loads with the game (the scenarios and their credits are theirs), so it joins the section when the game has loaded. */
export default function MapCredits(): JSX.Element {
  const t = useT();
  const registry = useRegistry();
  const seen = new Set<string>();
  const maps = registry.list().flatMap((summary) => {
    // A scenario kept out of the lists (the tutorial) shares a listed one's map and has no heading of its own.
    if (!summary.listed) return [];
    const { map } = registry.require(summary.id);
    if (seen.has(map.id)) return [];
    seen.add(map.id);
    return [{ attribution: map.attribution, id: map.id, name: summary.name }];
  });
  return (
    <>
      {maps.map(({ attribution, id, name }) => (
        <CreditCard key={id} name={name}>
          <ul className="plain-list">
            {attribution.map((entry) => (
              <li key={entry.text}>
                {entry.text}
                {entry.url === undefined ? null : (
                  <>
                    {" "}
                    <a href={entry.url} rel="noreferrer" target="_blank">
                      {t("home.credits.source")}
                    </a>
                  </>
                )}
              </li>
            ))}
          </ul>
        </CreditCard>
      ))}
    </>
  );
}
