import type { JSX, ReactNode } from "react";
import "../../i18n/en/home";
import { useT } from "../../i18n/useT";

/** One credited work: its name, "author · licence", a Source link, and any licence text folded under a toggle. */
export function CreditCard({
  author,
  children,
  licence,
  licenceText,
  name,
  source
}: {
  readonly author?: string | undefined;
  /** Anything more the card says (a map's attributions). */
  readonly children?: ReactNode;
  readonly licence?: { readonly text: string; readonly url?: string | undefined } | undefined;
  readonly licenceText?: string | undefined;
  readonly name: string;
  readonly source?: string | undefined;
}): JSX.Element {
  const t = useT();
  return (
    <article className="credit-card">
      <h3>{name}</h3>
      {author === undefined && licence === undefined ? null : (
        <p className="credit-by">
          {author}
          {author !== undefined && licence !== undefined ? " \u00b7 " : null}
          {licence === undefined ? null : licence.url === undefined ? (
            licence.text
          ) : (
            <a href={licence.url} rel="noreferrer" target="_blank">
              {licence.text}
            </a>
          )}
        </p>
      )}
      {children}
      {source === undefined ? null : (
        <p className="credit-source">
          <a href={source} rel="noreferrer" target="_blank">
            {t("home.credits.source")}
          </a>
        </p>
      )}
      {licenceText === undefined ? null : (
        <details className="licence">
          <summary>{t("home.credits.licence")}</summary>
          <pre className="licence-text">{licenceText}</pre>
        </details>
      )}
    </article>
  );
}
