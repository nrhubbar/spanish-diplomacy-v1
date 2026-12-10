import { type JSX, useId } from "react";
import { requireFaction } from "../../engine/lookup";
import type { FactionId, GameState, Scenario } from "../../engine/types";
import { useAppDispatch } from "../../hooks";
import { useT } from "../../i18n/useT";
import "../../i18n/en/buy";
import "../../i18n/en/info";
import { ButtonGlyph, ProjectIcon } from "../../components/BuyIcons";
import { Fold } from "../../components/Fold";
import { type BuildDistrict, buildDistricts, type ProjectRow } from "../../presentation/economy/production";
import { projectStats, projectTitle } from "../../presentation/economy/typeInfo";
import { placeQueue } from "../../presentation/economy/queues";
import { queueBuildOrder } from "../../state/gameActions";
import { placeOf, type PlanningSession } from "../../state/planning";
import { InfoPane, InfoTable } from "./InfoPane";
import { QueueList } from "./QueueList";

/** What the place card gives its Recruit and Build sections. */
export interface SectionProps {
  readonly scenario: Scenario;
  readonly session: PlanningSession;
}

/**
 * One project, one full-width button: its picture, its name, cost and the turn it would stand,
 * what it does, and a line kept for why it can't be added, so the row never changes size.
 */
function Project({ factionId, row }: { readonly factionId: FactionId; readonly row: ProjectRow }): JSX.Element {
  const t = useT();
  const dispatch = useAppDispatch();
  const id = useId();
  const greyed = row.reason !== undefined;
  return (
    <button
      aria-describedby={[
        `${id}-terms`,
        ...(row.effect === undefined ? [] : [`${id}-effect`]),
        ...(greyed ? [`${id}-reason`] : [])
      ].join(" ")}
      aria-disabled={greyed ? true : undefined}
      aria-label={t("buy.addNamed", { name: row.name })}
      className="buy-project"
      data-greyed={greyed}
      onClick={
        greyed
          ? undefined
          : () =>
              dispatch(
                queueBuildOrder({ factionId, kind: "build", project: row.project, subTerritoryId: row.subTerritoryId })
              )
      }
      type="button"
    >
      <ProjectIcon picture={row.picture} />
      <span className="buy-text">
        <span className="buy-title">{row.name}</span>
        <span className="buy-detail" id={`${id}-terms`}>
          {row.terms}
        </span>
        {row.effect === undefined ? null : (
          <span className="buy-detail" id={`${id}-effect`}>
            {row.effect}
          </span>
        )}
      </span>
      <span aria-hidden={greyed ? undefined : true} className="buy-reason" id={`${id}-reason`}>
        {row.reason ?? " "}
      </span>
      <ButtonGlyph kind="add" />
    </button>
  );
}

/** One district's projects. */
function District({
  district,
  factionId,
  scenario,
  state
}: {
  readonly district: BuildDistrict;
  readonly factionId: FactionId;
  readonly scenario: Scenario;
  readonly state: GameState;
}): JSX.Element {
  const t = useT();
  return (
    <div className="buy-district" data-district={district.subTerritoryId}>
      {district.rows.length === 0 ? (
        <p className="card-note">{t("buy.nothingToBuild")}</p>
      ) : (
        <ul aria-label={t("buy.projectsLabel", { district: district.name })} className="buy-list plain-list">
          {district.rows.map((row) => (
            <li className={row.project.kind === "link" ? undefined : "buy-item"} key={row.id}>
              <Project factionId={factionId} row={row} />
              {row.project.kind === "link" ? null : (
                <InfoPane name={row.name} title={projectTitle(scenario, row.project)}>
                  <div className="unit-frame">
                    <InfoTable caption={row.name} rows={projectStats(scenario, state, factionId, row.project)} />
                  </div>
                </InfoPane>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * The place card's Build section, its content only (the card gives it its fold).
 * It leads with the place's builds, each with its district, progress
 * and the turn it stands; then a fold per district the side holds here, the capital's first,
 * all closed and set in under Build, each saying how many builds it has. A place of one district
 * shows its projects without one.
 */
export function BuildSection({ scenario, session }: SectionProps): JSX.Element | null {
  const t = useT();
  const territoryId = placeOf(session);
  if (territoryId === undefined) return null;
  const {
    draft,
    factionId,
    game: { state }
  } = session;
  const districts = buildDistricts(scenario, state, factionId, territoryId, draft.plan.entries);
  const builds = placeQueue(scenario, state, factionId, territoryId, draft.plan.entries).builds;
  const { color } = requireFaction(scenario, factionId);
  const [first] = districts;
  return (
    <div className="buy-section" data-section="build">
      <h3 className="buy-heading">{t("buy.buildsTitle")}</h3>
      {builds.length === 0 ? (
        <p className="card-note">{t("buy.buildsNone")}</p>
      ) : (
        <QueueList color={color} label={t("buy.buildsTitle")} rows={builds} />
      )}
      {first === undefined ? (
        <p className="card-note">{t("buy.nothingToBuild")}</p>
      ) : districts.length === 1 ? (
        <District district={first} factionId={factionId} scenario={scenario} state={state} />
      ) : (
        <div className="buy-districts">
          {districts.map((district) => {
            const count = builds.filter((row) => row.subTerritoryId === district.subTerritoryId).length;
            return (
              <Fold
                key={district.subTerritoryId}
                section="district"
                title={district.name}
                {...(count === 0 ? {} : { count: t("buy.buildCount", { count }) })}
              >
                <District district={district} factionId={factionId} scenario={scenario} state={state} />
              </Fold>
            );
          })}
        </div>
      )}
    </div>
  );
}
