import { type JSX, useId } from "react";
import type { Clause, FactionId, TerritoryId } from "../../engine/types";
import { useT } from "../../i18n/useT";
import "../../i18n/en/diplomacyScreen";
import { camel } from "../../presentation/screens/diplomacy/camel";
import {
  tradeableItems,
  actionKinds,
  type Ground,
  groundKey,
  groundOf,
  joinable,
  type Kit,
  myPacts,
  nextTurn,
  placesOf,
  wholeGroundOf,
  counterpart,
  hasCounterpart,
  withCounterpart
} from "../../presentation/screens/diplomacy/clauseKit";
import { clauseName, pactTypeWord, sentence, sideName } from "../../presentation/screens/diplomacy/words";
import { amountText } from "../../presentation/economy/amounts";
import { itemName } from "../../presentation/diplomacy/treaties";

/** One clause of the treaty: its name, what it says in words, the few controls that change it, and Remove. */
interface Props {
  readonly clause: Clause;
  readonly kit: Kit;
  readonly onChange: (clause: Clause) => void;
  readonly onRemove: () => void;
}

export function ClauseRow({ clause, kit, onChange, onRemove }: Props): JSX.Element {
  const t = useT();
  const id = useId();
  const words = sentence(kit.scenario, clause);
  return (
    <li className="dip-clause" data-clause={clause.type}>
      <div className="dip-clause-head">
        <strong id={`${id}-name`}>{clauseName(clause)}</strong>
        <button
          aria-label={t("diplomacyScreen.removeLabel", { clause: words })}
          className="dip-remove"
          onClick={onRemove}
          type="button"
        >
          {t("diplomacyScreen.remove")}
        </button>
      </div>
      <p className="dip-clause-words">{words}</p>
      <Fields clause={clause} kit={kit} onChange={onChange} />
    </li>
  );
}

function Fields({ clause, kit, onChange }: Pick<Props, "clause" | "kit" | "onChange">): JSX.Element | null {
  const t = useT();
  const { me, others, scenario, state } = kit;
  const across = counterpart(clause, me);
  const withControl =
    others.length > 1 && across !== undefined && hasCounterpart(clause, me) ? (
      <Select
        label={t("diplomacyScreen.with")}
        onChange={(value) => {
          onChange(withCounterpart(clause, me, value as FactionId));
        }}
        options={others.map((other) => ({ label: sideName(scenario, other), value: other }))}
        value={across}
      />
    ) : null;
  const turns = Array.from({ length: kit.rules.limits.maxLifetime }, (_, index) => nextTurn(kit) + index);
  switch (clause.type) {
    case "transfer":
    case "subsidy":
      return (
        <>
          {withControl}
          <Stepper
            kit={kit}
            onChange={(amount) => {
              onChange({ ...clause, amount });
            }}
            resourceId={clause.resourceId}
            value={clause.amount}
          />
        </>
      );
    case "hand-ground": {
      const options = groundOf(scenario, state, clause.from);
      const key = groundKey(clause);
      return (
        <>
          {withControl}
          <Select
            label={t("diplomacyScreen.ground")}
            onChange={(value) => {
              const picked = options.find((ground) => groundKey(ground) === value);
              if (picked !== undefined)
                onChange({
                  from: clause.from,
                  ...(picked.subTerritoryId === undefined ? {} : { subTerritoryId: picked.subTerritoryId }),
                  ...(clause.secret === undefined ? {} : { secret: clause.secret }),
                  territoryId: picked.territoryId,
                  to: clause.to,
                  type: "hand-ground"
                });
            }}
            options={options.map((ground) => ({ label: ground.name, value: groundKey(ground) }))}
            value={key}
          />
        </>
      );
    }
    case "give-item": {
      const list = tradeableItems(scenario, state, me, clause.from === me ? "offer" : "ask");
      return (
        <>
          {withControl}
          <Select
            label={t("diplomacyScreen.item")}
            onChange={(value) => {
              onChange({ ...clause, itemId: value });
            }}
            options={list.map((item) => ({ label: itemName(scenario, item.id), value: item.id }))}
            value={clause.itemId}
          />
        </>
      );
    }
    case "passage":
      return (
        <>
          {withControl}
          <Places
            kit={kit}
            onChange={(territoryIds) => {
              onChange({ ...clause, territoryIds });
            }}
            options={wholeGroundOf(scenario, state, clause.from)}
            value={clause.territoryIds}
          />
        </>
      );
    case "joint-attack":
      return (
        <>
          {withControl}
          <Select
            label={t("diplomacyScreen.target")}
            onChange={(value) => {
              onChange({ ...clause, territoryId: value as TerritoryId });
            }}
            options={places(kit)}
            value={clause.territoryId}
          />
          <Select
            label={t("diplomacyScreen.turnField")}
            onChange={(value) => {
              onChange({ ...clause, turn: Number(value) });
            }}
            options={turns.map((turn) => ({ label: t("diplomacyScreen.turn", { turn }), value: String(turn) }))}
            value={String(clause.turn)}
          />
        </>
      );
    case "act-for-me":
      return (
        <>
          {withControl}
          <Stepper
            kit={kit}
            onChange={(amount) => {
              onChange({ ...clause, amount });
            }}
            resourceId={clause.resourceId}
            value={clause.amount}
          />
          <div aria-label={t("diplomacyScreen.action")} className="dip-chips" role="group">
            {actionKinds.map((kind) => (
              <button
                aria-pressed={clause.action.kind === kind}
                className="dip-chip"
                key={kind}
                onClick={() => {
                  onChange({ ...clause, action: { ...clause.action, kind } });
                }}
                type="button"
              >
                {t(`diplomacyScreen.action.${camel(kind)}`)}
              </button>
            ))}
          </div>
          <Select
            label={t("diplomacyScreen.target")}
            onChange={(value) => {
              onChange({ ...clause, action: { ...clause.action, territoryId: value as TerritoryId } });
            }}
            options={places(kit)}
            value={clause.action.territoryId}
          />
          <Select
            label={t("diplomacyScreen.turnField")}
            onChange={(value) => {
              onChange({ ...clause, turn: Number(value) });
            }}
            options={turns.map((turn) => ({ label: t("diplomacyScreen.turn", { turn }), value: String(turn) }))}
            value={String(clause.turn)}
          />
        </>
      );
    case "leave-pact":
      return (
        <Select
          label={t("diplomacyScreen.pact")}
          onChange={(value) => {
            onChange({ ...clause, pactId: value });
          }}
          options={myPacts(kit).map((pact) => ({
            label: `${pactTypeWord(pact.type)}: ${pact.members
              .filter((member) => member !== me)
              .map((member) => sideName(scenario, member))
              .join(", ")}`,
            value: pact.id
          }))}
          value={clause.pactId}
        />
      );
    case "non-aggression":
      return clause.pactId === undefined ? null : (
        <Select
          label={t("diplomacyScreen.pact")}
          onChange={(value) => {
            const pact = joinable(kit).find((candidate) => candidate.id === value);
            if (pact !== undefined)
              onChange({ ...clause, members: [...new Set([...pact.members, me, ...others])], pactId: pact.id });
          }}
          options={joinable(kit).map((pact) => ({
            label: `${pactTypeWord(pact.type)}: ${pact.members
              .filter((member) => member !== me)
              .map((member) => sideName(scenario, member))
              .join(", ")}`,
            value: pact.id
          }))}
          value={clause.pactId}
        />
      );
    default:
      return null;
  }
}

const places = (kit: Kit): readonly { readonly label: string; readonly value: string }[] =>
  placesOf(kit.scenario).map((place) => ({ label: place.name, value: place.territoryId }));

interface SelectProps {
  readonly label: string;
  readonly onChange: (value: string) => void;
  readonly options: readonly { readonly label: string; readonly value: string }[];
  readonly value: string;
}

function Select({ label, onChange, options, value }: SelectProps): JSX.Element {
  const id = useId();
  return (
    <label className="dip-field" htmlFor={id}>
      <span>{label}</span>
      <select
        id={id}
        onChange={(event) => {
          onChange(event.currentTarget.value);
        }}
        value={value}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}

/** An amount that goes up and down by one, between 1 and the scenario's largest. */
function Stepper({
  kit,
  onChange,
  resourceId,
  value
}: {
  readonly kit: Kit;
  readonly onChange: (amount: number) => void;
  readonly resourceId: string;
  readonly value: number;
}): JSX.Element {
  const t = useT();
  const max = kit.rules.limits.maxAmount;
  const shown = amountText(kit.scenario, { [resourceId]: value });
  return (
    <div aria-label={t("diplomacyScreen.amount")} className="dip-stepper" role="group">
      <button
        aria-label={t("diplomacyScreen.less")}
        disabled={value <= 1}
        onClick={() => {
          onChange(value - 1);
        }}
        type="button"
      >
        {"−"}
      </button>
      <output aria-live="polite">{shown}</output>
      <button
        aria-label={t("diplomacyScreen.more")}
        disabled={value >= max}
        onClick={() => {
          onChange(value + 1);
        }}
        type="button"
      >
        +
      </button>
    </div>
  );
}

/** The places a passage names: each can be taken out, and one more added from the giver's whole ground. */
function Places({
  kit,
  onChange,
  options,
  value
}: {
  readonly kit: Kit;
  readonly onChange: (ids: readonly TerritoryId[]) => void;
  readonly options: readonly Ground[];
  readonly value: readonly TerritoryId[];
}): JSX.Element {
  const t = useT();
  const room = value.length < kit.rules.limits.maxPassageTerritories;
  const free = options.filter((ground) => !value.includes(ground.territoryId));
  return (
    <div className="dip-places">
      <ul aria-label={t("diplomacyScreen.places")} className="dip-chips">
        {value.map((territoryId) => {
          const name =
            options.find((ground) => ground.territoryId === territoryId)?.name ??
            kit.scenario.index.territories.get(territoryId)?.name ??
            "";
          return (
            <li key={territoryId}>
              <button
                aria-label={t("diplomacyScreen.removePlace", { place: name })}
                className="dip-chip"
                disabled={value.length <= 1}
                onClick={() => {
                  onChange(value.filter((id) => id !== territoryId));
                }}
                type="button"
              >
                {name}
              </button>
            </li>
          );
        })}
      </ul>
      {room && free.length > 0 ? (
        <Select
          label={t("diplomacyScreen.addPlace")}
          onChange={(picked) => {
            if (picked !== "") onChange([...value, picked as TerritoryId]);
          }}
          options={[
            { label: "", value: "" },
            ...free.map((ground) => ({ label: ground.name, value: ground.territoryId }))
          ]}
          value=""
        />
      ) : null}
    </div>
  );
}
