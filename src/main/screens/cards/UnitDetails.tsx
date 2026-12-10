import { type JSX, useId } from "react";
import type { Scenario, UnitId, UnitState } from "../../engine/types";
import { BlockIcon } from "../../components/icons/blockIcons";
import { DieChip } from "../../components/DieChip";
import { FactTip } from "../../components/icons/factIcons";
import { NatoMarker } from "../../components/NatoMarker";
import { OrderIcon } from "../../components/icons/orderIcons";
import { useAppDispatch } from "../../hooks";
import { formatNumber } from "../../i18n";
import { useT } from "../../i18n/useT";
import "../../i18n/en/card";
import "../../i18n/en/unitBlock";
import type { BlockView } from "../../presentation/card/unitBlock";
import { type DieEffect, unitDieEffects } from "../../presentation/battle/dieEffects";
import { smallUnitCards, unitEffects, unitStats } from "../../presentation/card/unitFacts";
import { openSubject } from "../../state/gameActions";
import type { PlanningSession } from "../../state/planning";
import { InfoTable } from "./InfoPane";

/** A die effect's name with its icon, as a table's row header. */
function EffectName({ effect }: { readonly effect: DieEffect }): JSX.Element {
  return (
    <span className="effect-name">
      <FactTip
        kind={effect.kind}
        label={effect.name}
        note={effect.note}
        {...(effect.weatherId === undefined ? {} : { weatherId: effect.weatherId })}
      />
      <span>{effect.name}</span>
    </span>
  );
}

/**
 * What changes the die, as a table: each effect with its icon and its
 * value on the attacker's roll, then the total. Nothing changes it: a line says so.
 */
export function DieTable({
  effects,
  title
}: {
  readonly effects: readonly DieEffect[];
  readonly title: string;
}): JSX.Element {
  const t = useT();
  if (effects.length === 0) return <p className="card-note">{t("card.noDie")}</p>;
  const total = effects.reduce((sum, effect) => sum + effect.value, 0);
  return (
    <table className="data-table die-table">
      <caption>{title}</caption>
      <thead>
        <tr>
          <th scope="col">{t("card.effectColumn")}</th>
          <th scope="col">{t("card.dieColumn")}</th>
        </tr>
      </thead>
      <tbody>
        {effects.map((effect, index) => (
          <tr key={`${effect.kind}:${effect.name}:${String(index)}`}>
            <th scope="row">
              <EffectName effect={effect} />
            </th>
            <td>
              <DieChip value={effect.value} />
            </td>
          </tr>
        ))}
      </tbody>
      <tfoot>
        <tr>
          <th scope="row">{t("card.dieTotal")}</th>
          <td>
            <DieChip value={total} />
          </td>
        </tr>
      </tfoot>
    </table>
  );
}

/**
 * A unit's details as one table to the eye, in the facts grid's frame: each
 * row its icon (a button with its meaning) and its name, then its figure: attack, defence, men
 * with a strength bar, fatigue, morale, moves, upkeep in each resource. Then, in the same frame,
 * its effects on the die with a header row of their own (On the die, Attacking, Defending), each
 * a die chip: a second table, so its column headers are real ones. The same for
 * any side's unit (another side's reads only); then what else it does.
 */
export function UnitDetails({
  block,
  scenario,
  session,
  unitId
}: {
  readonly block?: BlockView;
  readonly scenario: Scenario;
  readonly session: PlanningSession;
  readonly unitId: UnitId;
}): JSX.Element {
  const t = useT();
  const dieId = useId();
  const { state } = session.game;
  const notes = unitEffects(scenario, state, unitId, false).filter((line) => line !== t("card.effectNone"));
  const { attacking, defending } = unitDieEffects(scenario, state, unitId);
  const effects = [...attacking, ...defending];
  // One row an effect by name, drawn with the first of its kind met.
  const named = effects.filter((effect, index) => effects.findIndex((each) => each.name === effect.name) === index);
  const cell = (list: readonly DieEffect[], name: string): JSX.Element => {
    const found = list.find((effect) => effect.name === name);
    return (
      <td className="die-cell">
        {found === undefined ? (
          <span className="card-note">{t("card.notApplied")}</span>
        ) : (
          <DieChip value={found.value} />
        )}
      </td>
    );
  };
  return (
    <div className="unit-details">
      <div className="unit-frame">
        <InfoTable
          before={
            block === undefined ? null : (
              <tr data-stat="blocked">
                <th scope="row">
                  <span className="effect-name">
                    <span className="unit-block-icon">
                      <BlockIcon kind={block.kind} />
                    </span>
                    <span>{t("unitBlock.rowTitle")}</span>
                  </span>
                </th>
                <td>
                  <span className="fact-value">{block.text}</span>
                </td>
              </tr>
            )
          }
          caption={t("card.unitTable")}
          rows={unitStats(scenario, state, unitId)}
        />
        <table aria-labelledby={dieId} className="data-table unit-table unit-die">
          <thead>
            <tr>
              <th id={dieId} scope="col">
                {t("card.onTheDie")}
              </th>
              <th scope="col">{t("card.attacking")}</th>
              <th scope="col">{t("card.defending")}</th>
            </tr>
          </thead>
          <tbody>
            {named.length === 0 ? (
              <tr>
                <td className="card-note" colSpan={3}>
                  {t("card.noDie")}
                </td>
              </tr>
            ) : (
              named.map((effect) => (
                <tr data-effect={effect.kind} key={effect.name}>
                  <th scope="row">
                    <EffectName effect={effect} />
                  </th>
                  {cell(attacking, effect.name)}
                  {cell(defending, effect.name)}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      {notes.length === 0 ? null : (
        <ul className="unit-effects">
          {notes.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * Another side's units as small cards: the NATO marker, the name, attack and
 * defence, a strength bar, and More, which opens the unit's details.
 */
export function UnitCards({
  label,
  scenario,
  session,
  units
}: {
  readonly label: string;
  readonly scenario: Scenario;
  readonly units: readonly UnitState[];
  readonly session: PlanningSession;
}): JSX.Element {
  const t = useT();
  const dispatch = useAppDispatch();
  return (
    <ul aria-label={label} className="unit-cards plain-list">
      {smallUnitCards(scenario, session.game.state, units).map((unit) => (
        <li className="enemy-unit" key={unit.unitId}>
          <NatoMarker
            {...(unit.color === undefined ? {} : { color: unit.color })}
            {...(unit.symbol === undefined ? {} : { symbol: unit.symbol })}
          />
          <span className="enemy-unit-text">
            <span className="unit-name">{unit.name}</span>
            <span className="unit-detail">
              {t("card.attackDefence", { attack: unit.attack, defence: unit.defence })}
            </span>
            <meter
              aria-label={t("card.menOf", { full: formatNumber(unit.fullMen), men: formatNumber(unit.men) })}
              className="strength-bar"
              max={unit.fullMen}
              min={0}
              value={unit.men}
            />
          </span>
          <button
            aria-label={t("card.moreOf", { name: unit.name })}
            className="row-button"
            onClick={() => dispatch(openSubject({ kind: "unit", unitId: unit.unitId }))}
            type="button"
          >
            <OrderIcon kind="details" />
            <span>{t("card.more")}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}
