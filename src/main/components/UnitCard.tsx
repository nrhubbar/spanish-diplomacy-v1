import type { JSX } from "react";
import { medallionMarkup } from "../assets/outcomes/outcomeArt";
import type { UnitCardView } from "../presentation/card/unitCard";
import { NatoMarker } from "./NatoMarker";
import { cssVariables } from "./style";

/**
 * A small unit card, as the map counter printed a unit: the side's
 * colour stripe, the NATO marker and short name, attack-defence (the full values struck through
 * when it fights with less), and a strength bar along the bottom. A ticked card glows; a
 * demoralized one is washed out and wears the medallion. Decorative: whatever holds it (a button
 * on the map, a row in the card) gives the unit's name.
 */
export function UnitCard({
  ticked = false,
  view
}: {
  readonly ticked?: boolean;
  readonly view: UnitCardView;
}): JSX.Element {
  return (
    <span
      aria-hidden="true"
      className="unit-card"
      data-demoralized={view.demoralized}
      data-reduced={view.full !== undefined}
      data-ticked={ticked}
      style={cssVariables({ "--faction-color": view.color, "--strength-share": view.share.toFixed(3) })}
    >
      <span className="unit-card-head">
        <NatoMarker color={view.color} {...(view.symbol === undefined ? {} : { symbol: view.symbol })} />
        <span className="unit-card-name">{view.shortName}</span>
      </span>
      {/* Spaces between the words, so they read apart (the card's grid and flex don't draw them). */}{" "}
      <span className="unit-card-values">
        <span className="unit-card-current">{view.values}</span>
        {view.full === undefined ? null : (
          <>
            {" "}
            <s className="unit-card-full">{view.full}</s>
          </>
        )}
      </span>
      <span className="unit-card-bar" />
      {view.demoralized ? (
        <span
          className="unit-card-demoralized"
          dangerouslySetInnerHTML={{ __html: medallionMarkup("demoralized", view.color) }}
        />
      ) : null}
    </span>
  );
}
