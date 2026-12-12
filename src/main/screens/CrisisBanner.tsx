import type { JSX } from "react";
import type { Crisis, CrisisEndedOutcome, FactionId, Scenario, TerritoryId } from "../engine/types";
import { type CrisisNotice, crisisNotices } from "../presentation/diplomacy/crisis";
import "../i18n/en/crisis";
import { useT } from "../i18n/useT";

interface CrisisBannerProps {
  /** The crises that ended in the turn just reported, so each shows once. Planning passes none. */
  readonly ended?: readonly CrisisEndedOutcome[];
  /** Draws up Military Access for an open crisis: the builder with the clause filled in, or the other side's card. */
  readonly onDraw: (notice: CrisisNotice) => void;
  /** Whether the builder can be filled in: while a turn is planned. The results screen opens talks instead. */
  readonly prefill?: boolean;
  readonly onOpenPlace: (territoryId: TerritoryId) => void;
  /** The crises still to settle, from the board. */
  readonly open: readonly Crisis[];
  readonly scenario: Scenario;
  readonly viewer: FactionId | undefined;
}

/**
 * A crisis the viewer is in, folded to a line so the map keeps its room: who, where, by when, and what settles it, with a button to open the
 * place and one to draw up Military Access. A crisis that ended says how, once.
 */
export function CrisisBanner({
  ended,
  onDraw,
  onOpenPlace,
  open,
  prefill = true,
  scenario,
  viewer
}: CrisisBannerProps): JSX.Element | null {
  const t = useT();
  const notices = crisisNotices(scenario, viewer, open, ended, prefill);
  if (notices.length === 0) return null;
  return (
    <section aria-label={t("crisis.region")} className="crisis-banner">
      {notices.map((notice) => (
        <details className="crisis-banner-item" data-status={notice.status} key={notice.key}>
          <summary>
            <span className="crisis-banner-title">{notice.title}</span>
            <span className="crisis-banner-brief">{notice.brief}</span>
          </summary>
          <p>{notice.text}</p>
          <div className="crisis-banner-actions">
            <button
              aria-label={notice.openName}
              onClick={() => {
                onOpenPlace(notice.place);
              }}
              type="button"
            >
              {notice.openLabel}
            </button>
            {notice.drawLabel === undefined ? null : (
              <button
                aria-label={notice.drawName}
                onClick={() => {
                  onDraw(notice);
                }}
                type="button"
              >
                {notice.drawLabel}
              </button>
            )}
          </div>
        </details>
      ))}
    </section>
  );
}
