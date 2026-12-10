import { type JSX, useEffect, useMemo, useRef, useState } from "react";
import { BackButton } from "../../components/BackButton";
import type { FactionId, TerritoryId } from "../../engine/types";
import { useAppDispatch, useAppSelector } from "../../hooks";
import { useT } from "../../i18n/useT";
import "../../i18n/en/diplomacyScreen";
import { type Build, emptyBuild } from "../../presentation/screens/diplomacy/build";
import {
  type BuilderModel,
  builderModel,
  clausesIn,
  leaveTo,
  withAttached,
  withBody,
  withChoice,
  withClauses,
  withSide
} from "../../presentation/screens/diplomacy/builder";
import type { Section } from "../../presentation/screens/diplomacy/clauseKit";
import { choiceName, refusalWords, stanceWord, turnsWord } from "../../presentation/screens/diplomacy/words";
import { glyphs } from "../../presentation/words/glyphs";
import { removeFromPlan } from "../../state/gameActions";
import { buildChanged, buildFinished } from "../../state/uiSlice";
import { ClauseRow } from "./ClauseRow";
import { applyFix, type Fix } from "./computer";
import { useDiplomacy, useHeadingFocus } from "./context";
import { Opinions } from "./Opinions";
import { RefusalLine, useTreaty } from "./parts";

/** What every section reads: the treaty being written, the builder's model, and how to change the treaty. */
interface SectionProps {
  readonly build: Build;
  readonly change: (next: Build) => void;
  readonly model: BuilderModel;
}

/**
 * The treaty builder, "you ask, you offer": who, then two short lists you add to with one tap,
 * how long, public or secret, the whole thing in plain words, what the computers would say, and
 * Send. The engine's own checks run on every change (`builderModel`), so a refusal is said here,
 * before sending. The same card writes a demand with a threat, with only what you ask and the
 * orders to attach.
 */
export function Builder(): JSX.Element {
  const t = useT();
  const dispatch = useAppDispatch();
  const send = useTreaty();
  const build = useAppSelector((root) => root.ui.view.build) ?? emptyBuild();
  const { act, committed, plan, scenario, state, viewer } = useDiplomacy();
  const heading = useHeadingFocus<HTMLHeadingElement>();
  const model = useMemo(
    () => builderModel({ build, committed, plan, scenario, state, viewer }),
    [build, committed, plan, scenario, state, viewer]
  );
  const change = (next: Build): void => {
    dispatch(buildChanged(next));
  };
  const props: SectionProps = { build, change, model };
  const sendIt = (): void => {
    if (!model.sendable) return;
    if (build.demand && build.attach.length > 0) dispatch(removeFromPlan(build.attach));
    send({
      body: model.body,
      kind: "draft-treaty",
      ...(build.amend === undefined ? {} : { draftId: build.amend.id, revision: build.amend.revision })
    });
    dispatch(
      build.amend === undefined
        ? buildFinished({ then: { note: "sent", view: "list" } })
        : buildFinished({ amended: build.amend.id, then: { id: build.amend.id, view: "draft" } })
    );
  };
  const side = model.names.join(", ");
  return (
    <div className="dip dip-builder" data-demand={build.demand}>
      <BackButton
        label={t("diplomacyScreen.cancel")}
        look="card"
        onBack={() => {
          dispatch(buildFinished({ then: leaveTo(build) }));
        }}
      />
      <h3 ref={heading} tabIndex={-1}>
        {build.demand ? t("diplomacyScreen.demandTitle") : t("diplomacyScreen.builderTitle")}
      </h3>
      {build.demand ? <p className="dip-note">{t("diplomacyScreen.demandIntro", { side })}</p> : null}
      <WhoSection {...props} />
      <ClauseSections {...props} />
      {build.demand ? <DemandSection {...props} /> : null}
      <LifetimeSection {...props} />
      <SummarySection {...props} />
      {build.demand ? (
        <p className="dip-note">{t("diplomacyScreen.demandWar", { side })}</p>
      ) : (
        <Opinions
          body={model.body}
          onFix={(suggestion: Fix) => {
            change(withBody(build, applyFix(model.body, suggestion.edit), viewer));
          }}
        />
      )}
      {model.refusal === undefined ? null : (
        <p className="dip-refusal" role="alert">
          {refusalWords(scenario, model.refusal)}
        </p>
      )}
      <RefusalLine />
      {act ? (
        <div className="dip-send">
          {build.demand ? null : <p className="dip-note">{t("diplomacyScreen.unmarked")}</p>}
          {build.amend === undefined ? null : <p className="dip-note">{t("diplomacyScreen.changesClear")}</p>}
          <button aria-disabled={!model.sendable} className="dip-button" data-main onClick={sendIt} type="button">
            {build.demand
              ? t("diplomacyScreen.demandSend")
              : build.amend === undefined
                ? t("diplomacyScreen.send")
                : t("diplomacyScreen.sendChanges")}
          </button>
        </div>
      ) : (
        <p className="dip-note">{t("diplomacyScreen.ended")}</p>
      )}
    </div>
  );
}

/** Who is at the table: a chip for each side (folded away past two), and a picker to add one. */
function WhoSection({ build, change, model }: SectionProps): JSX.Element {
  const t = useT();
  const [open, setOpen] = useState(false);
  const shown = !model.folds || open;
  const fixed = build.others.length <= 1 || build.amend !== undefined;
  return (
    <section aria-labelledby="dip-who" className="dip-section">
      <h4 id="dip-who">{t("diplomacyScreen.whoHeading")}</h4>
      {model.folds ? (
        <button
          aria-expanded={open}
          className="dip-fold"
          onClick={() => {
            setOpen(!open);
          }}
          type="button"
        >
          {t("diplomacyScreen.withCount", { count: build.others.length })}
        </button>
      ) : null}
      <ul className="dip-chips" hidden={!shown}>
        {build.others.map((id, index) => (
          <li key={id}>
            <button
              aria-disabled={fixed ? true : undefined}
              aria-label={fixed ? t("diplomacyScreen.chosenSide", { side: model.names[index] ?? "" }) : undefined}
              aria-pressed
              className="dip-chip"
              data-fixed={fixed ? "" : undefined}
              onClick={() => {
                if (!fixed) change(withSide(build, id, false));
              }}
              type="button"
            >
              <span aria-hidden="true">{`${glyphs.check} `}</span>
              {model.names[index]}
            </button>
          </li>
        ))}
      </ul>
      {shown && model.canAddSide ? (
        <label className="dip-field">
          <span>{t("diplomacyScreen.whoLimit", { max: model.maxParties })}</span>
          <select
            onChange={(event) => {
              const value = event.currentTarget.value as FactionId;
              if (value !== "") change(withSide(build, value, true));
            }}
            value=""
          >
            <option value="">{t("diplomacyScreen.add")}</option>
            {model.candidates.map(({ sides, stance }) => (
              <optgroup key={stance} label={stanceWord(stance)}>
                {sides.map((faction) => (
                  <option key={faction.id} value={faction.id}>
                    {faction.name}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </label>
      ) : null}
    </section>
  );
}

/** What you ask and what you offer (a demand asks only): each a list of clauses, and a menu to add one. */
function ClauseSections({ build, change, model }: SectionProps): JSX.Element {
  const t = useT();
  const list = useRef<HTMLDivElement>(null);
  const added = useRef(0);
  const total = build.asks.length + build.offers.length;
  // A clause just added takes the keyboard, so the next thing read is the one to set.
  useEffect(() => {
    if (total > added.current) list.current?.querySelector<HTMLElement>(`[data-new="true"]`)?.focus();
    added.current = total;
  }, [total]);
  const edit = (section: Section, next: Parameters<typeof withClauses>[2]): void => {
    change(withClauses(build, section, next));
  };
  return (
    <div ref={list}>
      {model.sections.map((section) => {
        const clauses = clausesIn(build, section);
        const open = build.menu === section;
        return (
          <section aria-labelledby={`dip-${section}`} className="dip-section" data-section={section} key={section}>
            <h4 id={`dip-${section}`}>
              {t(section === "ask" ? "diplomacyScreen.askHeading" : "diplomacyScreen.offerHeading")}
            </h4>
            {clauses.length === 0 ? (
              <p className="dip-note">{t("diplomacyScreen.nothingYet")}</p>
            ) : (
              <ul className="dip-clauses">
                {clauses.map((clause, index) => (
                  <ClauseRow
                    clause={clause}
                    key={`${String(index)}-${clause.type}`}
                    kit={model.kit}
                    onChange={(next) => {
                      edit(section, (all) => all.map((each, place) => (place === index ? next : each)));
                    }}
                    onRemove={() => {
                      edit(section, (all) => all.filter((_, place) => place !== index));
                    }}
                  />
                ))}
              </ul>
            )}
            <button
              aria-expanded={open}
              className="dip-button"
              data-quiet
              onClick={() => {
                change({ ...build, menu: open ? undefined : section });
              }}
              type="button"
            >
              {t(section === "ask" ? "diplomacyScreen.addToAsk" : "diplomacyScreen.addToOffer")}
            </button>
            {open ? (
              <ul aria-label={t("diplomacyScreen.menuLabel")} className="dip-menu">
                {model.menus[section].map(({ choice, disabled }) => (
                  <li key={choice}>
                    <button
                      className="dip-button"
                      data-choice={choice}
                      disabled={disabled}
                      onClick={() => {
                        change(withChoice(build, model.kit, section, choice));
                      }}
                      type="button"
                    >
                      {choiceName(choice)}
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
          </section>
        );
      })}
    </div>
  );
}

/** A demand's orders to attach (they leave the plan when it is sent) and its threat. */
function DemandSection({ build, change, model }: SectionProps): JSX.Element {
  const t = useT();
  const { scenario } = useDiplomacy();
  return (
    <section aria-labelledby="dip-attach" className="dip-section">
      <h4 id="dip-attach">{t("diplomacyScreen.demandOrders")}</h4>
      <p className="dip-note">{t("diplomacyScreen.demandLeaves")}</p>
      {model.attach.length === 0 && build.kept.length === 0 ? (
        <p className="dip-note">{t("diplomacyScreen.demandNoOrders")}</p>
      ) : (
        <ul className="dip-list">
          {model.attach.map((row) => (
            <li key={row.key}>
              <label className="dip-check">
                <input
                  checked={row.on}
                  disabled={row.full}
                  onChange={() => {
                    change(withAttached(build, row.key, !row.on));
                  }}
                  type="checkbox"
                />
                <span>{row.label}</span>
              </label>
            </li>
          ))}
        </ul>
      )}
      <p className="dip-note">{t("diplomacyScreen.demandMax", { max: model.maxAttached })}</p>
      <label className="dip-field">
        <span>{t("diplomacyScreen.demandThreat")}</span>
        <select
          onChange={(event) => {
            const value = event.currentTarget.value;
            change({ ...build, threat: value === "" ? undefined : (value as TerritoryId) });
          }}
          value={build.threat ?? ""}
        >
          <option value="">{t("diplomacyScreen.demandThreatNone")}</option>
          {scenario.territories.map((territory) => (
            <option key={territory.id} value={territory.id}>
              {territory.name}
            </option>
          ))}
        </select>
      </label>
    </section>
  );
}

/** How long the treaty lasts, and whether it is secret. */
function LifetimeSection({ build, change, model }: SectionProps): JSX.Element {
  const t = useT();
  return (
    <section aria-labelledby="dip-life" className="dip-section">
      <h4 id="dip-life">{t("diplomacyScreen.lifetimeHeading")}</h4>
      <div aria-labelledby="dip-life" className="dip-chips" role="group">
        {model.lifetimes.map((turns) => (
          <button
            aria-pressed={build.lifetime === turns}
            className="dip-chip"
            key={turns}
            onClick={() => {
              change({ ...build, lifetime: turns });
            }}
            type="button"
          >
            {turnsWord(turns)}
          </button>
        ))}
      </div>
      <label className="dip-check">
        <input
          checked={build.secret}
          onChange={() => {
            change({ ...build, secret: !build.secret });
          }}
          type="checkbox"
        />
        <span>
          {t("diplomacyScreen.secret")}
          <span className="dip-button-note">{t("diplomacyScreen.secretHint")}</span>
        </span>
      </label>
    </section>
  );
}

/** The treaty in plain words, said again as it changes. */
function SummarySection({ build, model }: SectionProps): JSX.Element {
  const t = useT();
  return (
    <section aria-labelledby="dip-plain" aria-live="polite" className="dip-section dip-plain">
      <h4 id="dip-plain">{t("diplomacyScreen.summaryHeading")}</h4>
      {model.summary.length === 0 ? (
        <p className="dip-note">{t("diplomacyScreen.summaryEmpty")}</p>
      ) : (
        <>
          {model.summary.map((line, index) => (
            <p key={index}>{line}</p>
          ))}
          <p>{t("diplomacyScreen.summaryLasts", { turns: turnsWord(build.lifetime) })}</p>
        </>
      )}
    </section>
  );
}
