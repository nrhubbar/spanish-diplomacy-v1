import { type JSX, type ReactNode, Suspense } from "react";
import { BackButton } from "../components/BackButton";
import { gated } from "../components/GameLoading";
import { LucideIcon } from "../components/icons/lucide";
import { credits } from "../audio/credits";
import { useSession } from "../hooks";
import { routeForSession } from "../state/routing";
import "../i18n/en/home";
import { useT } from "../i18n/useT";
import { SoftwareCredits } from "./shell/SoftwareCredits";

// The map sources come with the game; where it cannot load the section is whole without them, and the next visit tries again.
const MapCredits = gated(() => import("./shell/MapCredits"), { quiet: true });

function Section({
  children,
  summary,
  title
}: {
  readonly children: ReactNode;
  readonly summary: string;
  readonly title: string;
}): JSX.Element {
  return (
    <details className="credit-section">
      <summary>
        <h2>{title}</h2>
        <small>{summary}</small>
      </summary>
      <div className="credit-body">{children}</div>
    </details>
  );
}

/** Everything the game uses that has a source or a licence, in closed sections. */
export function CreditsScreen(): JSX.Element {
  const t = useT();
  const session = useSession();

  return (
    <main className="screen card-screen credits-screen" aria-labelledby="credits-title">
      <BackButton to={routeForSession(session)} top />
      <p className="screen-kicker">{t("home.credits.kicker")}</p>
      <h1 id="credits-title">
        <LucideIcon name="scroll-text" />
        {t("home.credits")}
      </h1>
      {credits.map(({ key, lines }) => (
        <Section key={key} summary={t(`home.credits.${key}Summary`)} title={t(`home.credits.${key}`)}>
          {lines.map((line) => (
            <p key={line.map(({ text }) => text).join("")}>
              {line.map(({ text, url }, at) =>
                url === undefined ? (
                  text
                ) : (
                  <a href={url} key={at} rel="noreferrer" target="_blank">
                    {text}
                  </a>
                )
              )}
            </p>
          ))}
        </Section>
      ))}
      <Section summary={t("home.credits.mapsSummary")} title={t("home.credits.maps")}>
        <Suspense fallback={null}>
          <MapCredits />
        </Suspense>
      </Section>
      <Section summary={t("home.credits.iconsSummary")} title={t("home.credits.icons")}>
        <p>{t("home.credits.iconsBody")}</p>
        <p>{t("home.credits.iconsFeather")}</p>
        <p>{t("home.credits.fonts")}</p>
      </Section>
      <SoftwareCredits />
    </main>
  );
}
