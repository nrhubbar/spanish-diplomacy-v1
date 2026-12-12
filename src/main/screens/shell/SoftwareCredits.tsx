import { type JSX, useState } from "react";
import "../../i18n/en/home";
import { CreditCard } from "./CreditCard";
import { LoadingText } from "../../components/LoadingText";
import { useT } from "../../i18n/useT";

/** One library the game ships, as the build wrote it down (`scripts/licences.ts`). */
export interface ShippedLicence {
  readonly author?: string;
  readonly licence: string;
  readonly name: string;
  readonly text?: string;
  readonly version: string;
}

type Loaded =
  | { readonly status: "failed" }
  | { readonly status: "loading" }
  | { readonly list: readonly ShippedLicence[]; readonly status: "ready" };

/** The libraries and their licences. The list is fetched when the section first opens: most players never open it. */
export function SoftwareCredits(): JSX.Element {
  const t = useT();
  const [loaded, setLoaded] = useState<Loaded | undefined>(undefined);

  const open = (): void => {
    if (loaded !== undefined && loaded.status !== "failed") return;
    setLoaded({ status: "loading" });
    fetch(`${import.meta.env.BASE_URL}software-licences.json`)
      .then((response) =>
        response.ok ? (response.json() as Promise<readonly ShippedLicence[]>) : Promise.reject(new Error("no list"))
      )
      .then((list) => {
        setLoaded({ list, status: "ready" });
      })
      .catch(() => {
        setLoaded({ status: "failed" });
      });
  };

  return (
    <details
      className="credit-section"
      onToggle={(event) => {
        if (event.currentTarget.open) open();
      }}
    >
      <summary>
        <h2>{t("home.credits.software")}</h2>
        <small>{t("home.credits.softwareSummary")}</small>
      </summary>
      <div className="credit-body">
        {loaded === undefined || loaded.status === "loading" ? (
          <p>
            <LoadingText text={t("home.credits.softwareLoading")} />
          </p>
        ) : null}
        {loaded?.status === "failed" ? <p role="alert">{t("home.credits.softwareFailed")}</p> : null}
        {loaded?.status === "ready"
          ? loaded.list.map((entry) => (
              <CreditCard
                author={entry.author}
                key={`${entry.name}@${entry.version}`}
                licence={{ text: entry.licence }}
                licenceText={entry.text ?? entry.author ?? entry.licence}
                name={`${entry.name} ${entry.version}`}
              />
            ))
          : null}
      </div>
    </details>
  );
}
