import { type JSX, useState } from "react";
import type { Scenario, SubTerritoryId } from "../../engine/types";
import { useAppDispatch } from "../../hooks";
import { useT } from "../../i18n/useT";
import "../../i18n/en/buy";
import "../../i18n/en/card";
import { ButtonGlyph, ProjectIcon } from "../../components/BuyIcons";
import { type BuildGroup, buildGroups } from "../../presentation/production";
import { queueBuildOrder, removeFromPlan } from "../../state/gameSlice";
import { type PlanKey, placeOf, planOrders, type PlanningSession } from "../../state/planning";

interface SectionProps {
  readonly scenario: Scenario;
  readonly session: PlanningSession;
}

/** The district open at first: the capital's, else the first. */
export function openAtFirst(groups: readonly BuildGroup<string>[]): SubTerritoryId | undefined {
  return (groups.find((group) => group.capital) ?? groups[0])?.subTerritoryId;
}

/**
 * One district's projects and builds. Each project a row of the same shape whatever is ordered:
 * its icon, name, cost and the turn it would stand, what it does, a line kept for its reason, and
 * Add. Under them, so they never move, the district's builds with the turn each stands, and Remove
 * on this turn's.
 */
function District({ factionId, group }: { readonly factionId: PlanningSession["factionId"]; readonly group: BuildGroup<PlanKey> }): JSX.Element {
  const t = useT();
  const dispatch = useAppDispatch();
  return (
    <>
      <ul aria-label={t("buy.buildChoices", { district: group.name })} className="buy-list plain-list">
        {group.rows.map((row) => (
          <li className="buy-row" data-greyed={row.reason !== undefined} data-shape="button" key={row.id}>
            <ProjectIcon icon={row.icon} />
            <span className="buy-text">
              <span className="buy-title">{row.name}</span>
              <span className="buy-detail">{row.terms}</span>
              {row.effect === undefined ? null : <span className="buy-detail buy-effect">{row.effect}</span>}
              <span aria-hidden={row.reason === undefined ? true : undefined} className="buy-reason">{row.reason ?? " "}</span>
            </span>
            <span className="buy-actions">
              <button
                aria-disabled={row.reason === undefined ? undefined : true}
                aria-label={t("card.addNamed", { name: row.name })}
                className="row-button"
                onClick={row.reason === undefined ? () => dispatch(queueBuildOrder({ factionId, kind: "build", project: row.project, subTerritoryId: row.subTerritoryId })) : undefined}
                type="button"
              >
                <ButtonGlyph kind="add" />
                {t("card.add")}
              </button>
            </span>
          </li>
        ))}
      </ul>
      <h4 className="buy-heading">{t("buy.buildsHere", { district: group.name })}</h4>
      {group.queue.length === 0 ? <p className="card-note">{t("buy.buildsNone")}</p> : (
        <ul aria-label={t("buy.buildsHere", { district: group.name })} className="buy-list plain-list">
          {group.queue.map((row) => (
            <li className="buy-row" data-shape="line" data-stage={row.stage} key={row.id}>
              <ProjectIcon icon={row.icon} />
              <span className="buy-text">
                <span className="buy-title">{row.name}</span>
                <span className="buy-detail">{row.status}</span>
              </span>
              {row.key === undefined ? null : (
                <span className="buy-actions">
                  <button aria-label={t("card.removeNamed", { name: row.name })} className="row-button" onClick={() => dispatch(removeFromPlan([row.key!]))} type="button">
                    <ButtonGlyph kind="remove" />
                    {t("card.remove")}
                  </button>
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

/**
 * $5, U-14: the place card's Build section. One collapsible part per district, the capital's
 * open first; a place of one district shows it without a heading.
 */
export function BuildSection({ scenario, session }: SectionProps): JSX.Element | null {
  const t = useT();
  const [toggled, setToggled] = useState<Readonly<Record<string, boolean>>>({});
  const territoryId = placeOf(session);
  const { draft, factionId, game: { state } } = session;
  if (territoryId === undefined) return null;
  const groups = buildGroups(scenario, state, factionId, territoryId, planOrders(draft.plan), draft.plan.entries);
  if (groups.length === 0) return <p className="card-note">{t("card.nothingToBuild")}</p>;
  const [only] = groups;
  if (groups.length === 1 && only !== undefined) {
    return (
      <div className="buy-section" data-section="build">
        <District factionId={factionId} group={only} />
      </div>
    );
  }
  const first = openAtFirst(groups);
  return (
    <div className="buy-section" data-section="build">
      {groups.map((group) => {
        const open = toggled[group.subTerritoryId] ?? group.subTerritoryId === first;
        const body = `build-district-${group.subTerritoryId}`;
        return (
          <section className="buy-district" data-open={open} key={group.subTerritoryId}>
            <h4 className="buy-district-heading">
              <button aria-controls={body} aria-expanded={open} className="buy-district-toggle" onClick={() => { setToggled({ ...toggled, [group.subTerritoryId]: !open }); }} type="button">
                <ButtonGlyph kind="chevron" />
                <span className="buy-district-name">{group.name}</span>
                <span className="buy-district-count">{t("buy.buildCount", { count: group.queue.length })}</span>
              </button>
            </h4>
            {open ? <div id={body}><District factionId={factionId} group={group} /></div> : null}
          </section>
        );
      })}
    </div>
  );
}
