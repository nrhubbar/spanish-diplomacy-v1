import type { JSX } from "react";
import type { ScenarioSummary } from "../scenarios/registry";
import "../i18n/en/app";
import { useT } from "../i18n/useT";

/**
 * A scenario picker's options, by name. An option holds only text, so an experimental scenario's
 * option says so in its name; the chosen one also gets a tag beside the picker (`ExperimentalTag`).
 */
export function ScenarioOptions({ scenarios }: { readonly scenarios: readonly ScenarioSummary[] }): JSX.Element {
  const t = useT();
  return (
    <>
      {scenarios.map((summary) => (
        <option key={summary.id} value={summary.id}>
          {summary.experimental ? t("app.setup.experimentalName", { name: summary.name }) : summary.name}
        </option>
      ))}
    </>
  );
}

/** The small Experimental tag after a chosen scenario's name; nothing for a finished one. */
export function ExperimentalTag({ summary }: { readonly summary: ScenarioSummary | undefined }): JSX.Element | null {
  const t = useT();
  if (summary?.experimental !== true) return null;
  return <span className="experimental-tag">{t("app.setup.experimental")}</span>;
}
