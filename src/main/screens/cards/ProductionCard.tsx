import type { JSX } from "react";
import { requireFaction } from "../../engine/lookup";
import type { Scenario, TerritoryId } from "../../engine/types";
import { useT } from "../../i18n/useT";
import "../../i18n/en/buy";
import { sideQueues } from "../../presentation/economy/queues";
import type { PlanningSession } from "../../state/planning";
import type { CardContent } from "../shell/CardHost";
import { QueueList } from "./QueueList";

interface ProductionProps {
  /** Opens a place's card, from any of its rows. */
  readonly onOpenPlace: (territoryId: TerritoryId) => void;
  readonly scenario: Scenario;
  readonly session: PlanningSession;
}

/**
 * Every unit the side has in training and every build in its districts,
 * this turn's orders among them, grouped by place. Each row opens its place; this turn's orders
 * keep their Remove, as in the place's own Recruit and Build sections.
 */
function Production({ onOpenPlace, scenario, session }: ProductionProps): JSX.Element {
  const t = useT();
  const {
    draft,
    factionId,
    game: { state }
  } = session;
  const places = sideQueues(scenario, state, factionId, draft.plan.entries);
  const { color } = requireFaction(scenario, factionId);
  if (places.length === 0) return <p className="card-note">{t("buy.productionNone")}</p>;
  return (
    <div className="buy-section production-list">
      <p className="card-note">{t("buy.productionIntro")}</p>
      {places.map((place) => (
        <section className="buy-place" data-place={place.territoryId} key={place.territoryId}>
          <h3 className="buy-heading">{place.name}</h3>
          <QueueList
            color={color}
            label={place.name}
            onOpen={(row) => {
              onOpenPlace(row.territoryId);
            }}
            place={place.name}
            rows={[...place.recruits, ...place.builds]}
          />
        </section>
      ))}
    </div>
  );
}

/** The Production card for the card host, opened from the Funds detail and the Orders list. */
export function productionCard(props: ProductionProps, title: string): CardContent {
  return { body: <Production {...props} />, tall: true, title };
}
