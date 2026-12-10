import type { JSX } from "react";
import { requireFaction } from "../../engine/lookup";
import type { BattleOutcome, BattleSide, Scenario, TerritoryId } from "../../engine/types";
import { sideFactions } from "../../presentation/battle/battles";
import { glyphs } from "../../presentation/words/glyphs";
import { RoleBadge } from "../../components/RoleBadge";
import type { StandingRoleKind } from "../../presentation/battle/standing";
import { cssVariables } from "../../components/style";
import { factionName, listNames, territoryName, unitName } from "../../presentation/words/names";
import "../../i18n/en/battle";
import { useT } from "../../i18n/useT";

/** Both sides of one battle: factions, each army with its value, and the side totals. */
export function BattleSides({
  battle,
  scenario
}: {
  readonly battle: BattleOutcome;
  readonly scenario: Scenario;
}): JSX.Element {
  const site = battle.site.kind === "meeting" ? undefined : battle.site.territoryId;
  return (
    <div className="battle-sides">
      <SideBlock role="attacker" scenario={scenario} side={battle.attacker} site={site} value="attack" />
      <SideBlock role="defender" scenario={scenario} side={battle.defender} site={site} value="defence" />
    </div>
  );
}

interface SideBlockProps {
  readonly role: StandingRoleKind;
  readonly scenario: Scenario;
  readonly side: BattleSide;
  /** The battle territory; armies that fought from elsewhere name their origin. */
  readonly site: TerritoryId | undefined;
  readonly value: string;
}

function SideBlock({ role, scenario, side, site, value }: SideBlockProps): JSX.Element {
  const t = useT();
  const factions = sideFactions(side);
  const color = factions[0] === undefined ? "hsla(29, 17%, 30%, 1)" : requireFaction(scenario, factions[0]).color;
  return (
    <div className="battle-side" style={cssVariables({ "--faction-color": color })}>
      <p className="battle-side-head">
        <span className="battle-side-role">
          <RoleBadge role={role} />
        </span>
        <span className="battle-side-faction">{listNames(factions.map((id) => factionName(scenario, id)))}</span>
        <span className="battle-side-value">
          <span className="visually-hidden">{t("battle.total", { value })}</span>
          {String(side.value)}
        </span>
      </p>
      <ul className="battle-armies">
        {side.armies.map((army) => (
          <li key={army.unitId}>
            <span>
              {unitName(scenario, army.unitId)}
              {army.from === site ? null : (
                <span className="battle-army-from">
                  {t("battle.from", { dot: glyphs.dot, place: territoryName(scenario, army.from) })}
                </span>
              )}
            </span>
            <span className="battle-army-value">
              <span className="visually-hidden">{`${value} `}</span>
              {String(army.value)}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
