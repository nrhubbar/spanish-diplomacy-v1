import type { JSX } from "react";
import { Flag } from "../../components/Flag";
import type { Scenario } from "../../engine/types";
import "../../i18n/en/online";
import { useT } from "../../i18n/useT";
import { useOnline } from "../online/OnlineContext";

/**
 * Who played each faction this turn, in an online game: the name a person chose (You for the
 * reader's own), or the faction as a computer's. Folded shut, so the news comes first. Nothing
 * renders for a game on this device.
 */
export function PlayedBy({ scenario }: { readonly scenario: Scenario }): JSX.Element | null {
  const t = useT();
  const { game } = useOnline();
  if (game === undefined || game.status === "LOBBY") return null;
  return (
    <details className="pane-section played-by">
      <summary>{t("online.report.playedBy")}</summary>
      <ul className="action-rows seat-rows">
        {scenario.factions.map((faction) => {
          const seat = game.seats.find((candidate) => candidate.factionId === faction.id);
          const who =
            seat?.holder !== "PERSON"
              ? t("online.name.computer", { faction: faction.name })
              : seat.mine
                ? t("online.game.you")
                : (seat.name ?? t("online.lobby.player"));
          return (
            <li className="seat-row" key={faction.id}>
              <span className="seat-side">
                <Flag faction={faction} />
                <span className="seat-name">{seat?.holder === "PERSON" ? faction.name : who}</span>
              </span>
              {seat?.holder === "PERSON" ? <span className="seat-who">{who}</span> : null}
            </li>
          );
        })}
      </ul>
    </details>
  );
}
