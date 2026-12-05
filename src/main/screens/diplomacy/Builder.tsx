import { type JSX, useEffect, useMemo, useRef, useState } from "react";
import type { Clause, DiplomacyRefusal, DraftBody, FactionId, Order, UnitId } from "../../engine/types";
import { useAppDispatch } from "../../hooks";
import { useT } from "../../i18n/useT";
import "../../i18n/en/diplomacyScreen";
import { removeFromPlan } from "../../state/gameSlice";
import { amendedDrafts, changeBuild, emptyBuild, startBuild, useBuild } from "./builderStore";
import { bodyClauses, type Choice, type Kit, menuFor, type Section, sectionOf, startClause } from "./clauseKit";
import { ClauseRow } from "./ClauseRow";
import { applyFix, type Fix } from "./computer";
import { useDiplomacy, useHeadingFocus } from "./context";
import { draftRefusal, rulesOf, stanceOf, stances } from "./model";
import { openDraft, openList, openSide } from "./nav";
import { Opinions } from "./Opinions";
import { RefusalLine, useTreaty } from "./parts";
import { choiceName, placeName, refusalWords, sentences, sideName, stanceWord, turnsWord } from "./words";
import { requireFaction } from "../../engine/lookup";

const lifetimes = (max: number): readonly number[] => [...new Set([1, 2, 3, 5, max].filter((turns) => turns >= 1 && turns <= max))];

const isAttachable = (order: Order): boolean => order.kind === "move" || order.kind === "air-mission";

/**
 * The treaty builder, "you ask, you offer": who, then two short lists you add to with one tap,
 * how long, public or secret, the whole thing in plain words, what the computers would say, and
 * Send. The engine's own checks run on every change, so a refusal is said here, before sending.
 * The same card writes a demand with a threat, with only what you ask and the orders to attach.
 */
export function Builder(): JSX.Element {
  const t = useT();
  const dispatch = useAppDispatch();
  const send = useTreaty();
  const build = useBuild();
  const { act, committed, plan, scenario, state, viewer } = useDiplomacy();
  const heading = useHeadingFocus<HTMLHeadingElement>();
  const rules = rulesOf(scenario);
  const kit = useMemo<Kit>(() => ({ me: viewer, others: build.others, rules, scenario, state }), [build.others, rules, scenario, state, viewer]);
  const attached = useMemo(() => build.attach.flatMap((key) => plan.filter((entry) => entry.key === key).map((entry) => entry.order)), [build.attach, plan]);
  const body = useMemo<DraftBody>(() => ({
    clauses: bodyClauses(build.asks, build.demand ? [] : build.offers, build.secret),
    lifetime: build.lifetime,
    parties: [viewer, ...build.others],
    ...(build.demand ? { ultimatum: { orders: [...build.kept, ...attached], ...(build.threat === undefined ? {} : { threat: build.threat }) } } : {})
  }), [attached, build, viewer]);
  const ordered = useMemo<ReadonlySet<UnitId>>(() => new Set(plan.filter((entry) => !build.attach.includes(entry.key) && "unitId" in entry.order).map((entry) => ("unitId" in entry.order ? entry.order.unitId : undefined) as UnitId)), [build.attach, plan]);
  const refusal = useMemo<DiplomacyRefusal | undefined>(() => {
    if (body.clauses.length === 0 || build.others.length === 0) return undefined;
    return draftRefusal(scenario, state, viewer, body, ordered, committed, build.amend);
  }, [body, build.amend, build.others.length, committed, ordered, scenario, state, viewer]);
  const [whoOpen, setWhoOpen] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const added = useRef(0);
  const total = build.asks.length + build.offers.length;
  // A clause just added takes the keyboard, so the next thing read is the one to set.
  useEffect(() => {
    if (total > added.current) list.current?.querySelector<HTMLElement>(`[data-new="true"]`)?.focus();
    added.current = total;
  }, [total]);
  const { limits } = rules;
  const candidates = scenario.factions.filter((faction) => faction.id !== viewer && !build.others.includes(faction.id));
  const many = build.others.length > 2;
  const sections: readonly Section[] = build.demand ? ["ask"] : ["ask", "offer"];
  const clausesOf = (section: Section): readonly Clause[] => (section === "ask" ? build.asks : build.offers);
  const edit = (section: Section, change: (clauses: readonly Clause[]) => readonly Clause[]): void => {
    changeBuild((now) => (section === "ask" ? { ...now, asks: change(now.asks) } : { ...now, offers: change(now.offers) }));
  };
  const add = (section: Section, choice: Choice): void => {
    const made = startClause(kit, section, choice);
    if (made === undefined) return;
    changeBuild((now) => ({ ...(section === "ask" ? { ...now, asks: [...now.asks, made] } : { ...now, offers: [...now.offers, made] }), menu: undefined }));
  };
  const summary = [
    ...(build.demand || build.offers.length === 0 ? [] : [t("diplomacyScreen.summaryOffer", { clauses: sentences(scenario, build.offers) })]),
    ...(build.asks.length === 0 ? [] : [t("diplomacyScreen.summaryAsk", { clauses: sentences(scenario, build.asks) })])
  ];
  const fix = (suggestion: Fix): void => {
    const next = applyFix(body, suggestion.edit);
    changeBuild((now) => ({
      ...now,
      asks: next.clauses.filter((clause) => sectionOf(clause, viewer) === "ask"),
      lifetime: next.lifetime,
      offers: next.clauses.filter((clause) => sectionOf(clause, viewer) === "offer")
    }));
  };
  const sendIt = (): void => {
    if (refusal !== undefined || body.clauses.length === 0) return;
    if (build.demand && build.attach.length > 0) dispatch(removeFromPlan(build.attach));
    send({ body, kind: "draft-treaty", ...(build.amend === undefined ? {} : { draftId: build.amend.id, revision: build.amend.revision }) });
    if (build.amend === undefined) {
      startBuild(emptyBuild());
      openList("sent");
    } else {
      amendedDrafts.add(build.amend.id);
      const { id } = build.amend;
      startBuild(emptyBuild());
      openDraft(id);
    }
  };
  const leave = (): void => {
    const [first] = build.others;
    startBuild(emptyBuild());
    if (first !== undefined && build.others.length === 1 && build.amend === undefined) openSide(first);
    else if (build.amend !== undefined) openDraft(build.amend.id);
    else openList();
  };
  const names = build.others.map((id) => sideName(scenario, id));
  const title = build.demand ? t("diplomacyScreen.demandTitle") : t("diplomacyScreen.builderTitle");
  const canAttach = plan.filter((entry) => isAttachable(entry.order));
  return (
    <div className="dip dip-builder" data-demand={build.demand}>
      <button className="dip-back" onClick={leave} type="button">{t("diplomacyScreen.cancel")}</button>
      <h3 ref={heading} tabIndex={-1}>{title}</h3>
      {build.demand ? <p className="dip-note">{t("diplomacyScreen.demandIntro", { side: names.join(", ") })}</p> : null}

      <section aria-labelledby="dip-who" className="dip-section">
        <h4 id="dip-who">{t("diplomacyScreen.whoHeading")}</h4>
        {many ? <button aria-expanded={whoOpen} className="dip-fold" onClick={() => { setWhoOpen(!whoOpen); }} type="button">{t("diplomacyScreen.withCount", { count: build.others.length })}</button> : null}
        <ul className="dip-chips" hidden={many && !whoOpen}>
          {build.others.map((id) => {
            const fixed = build.others.length <= 1 || build.amend !== undefined;
            return (
              <li key={id}>
              <button aria-disabled={fixed ? true : undefined} aria-pressed className="dip-chip" data-fixed={fixed ? "" : undefined} onClick={() => { if (!fixed) changeBuild((now) => ({ ...now, others: now.others.filter((other) => other !== id) })); }} type="button">
                <span aria-hidden="true">{"\u2713 "}</span>
                {requireFaction(scenario, id).name}
                {fixed ? <span className="visually-hidden">{`, ${t("diplomacyScreen.chosen")}`}</span> : null}
              </button>
            </li>
            );
          })}
        </ul>
        {many && !whoOpen ? null : build.amend !== undefined || build.demand || build.others.length + 1 >= limits.maxParties || candidates.length === 0 ? null : (
          <label className="dip-field">
            <span>{t("diplomacyScreen.whoLimit", { max: limits.maxParties })}</span>
            <select onChange={(event) => { const value = event.currentTarget.value as FactionId; if (value !== "") changeBuild((now) => ({ ...now, others: [...now.others, value] })); }} value="">
              <option value="">{t("diplomacyScreen.add")}</option>
              {stances.map((stance) => {
                const group = candidates.filter((faction) => stanceOf(scenario, state, viewer, faction.id) === stance);
                return group.length === 0 ? null : <optgroup key={stance} label={stanceWord(stance)}>{group.map((faction) => <option key={faction.id} value={faction.id}>{faction.name}</option>)}</optgroup>;
              })}
            </select>
          </label>
        )}
      </section>

      <div ref={list}>
        {sections.map((section) => {
          const clauses = clausesOf(section);
          const menu = menuFor(kit, section);
          const open = build.menu === section;
          return (
            <section aria-labelledby={`dip-${section}`} className="dip-section" data-section={section} key={section}>
              <h4 id={`dip-${section}`}>{t(section === "ask" ? "diplomacyScreen.askHeading" : "diplomacyScreen.offerHeading")}</h4>
              {clauses.length === 0 ? <p className="dip-note">{t("diplomacyScreen.nothingYet")}</p> : (
                <ul className="dip-clauses">
                  {clauses.map((clause, index) => (
                    <ClauseRow
                      clause={clause}
                      key={`${String(index)}-${clause.type}`}
                      kit={kit}
                      onChange={(next) => { edit(section, (all) => all.map((each, place) => (place === index ? next : each))); }}
                      onRemove={() => { edit(section, (all) => all.filter((_, place) => place !== index)); }}
                    />
                  ))}
                </ul>
              )}
              <button aria-expanded={open} className="dip-button" data-quiet onClick={() => { changeBuild((now) => ({ ...now, menu: open ? undefined : section })); }} type="button">{t(section === "ask" ? "diplomacyScreen.addToAsk" : "diplomacyScreen.addToOffer")}</button>
              {open ? (
                <ul aria-label={t("diplomacyScreen.menuLabel")} className="dip-menu">
                  {menu.map((choice) => (
                    <li key={choice}><button className="dip-button" data-choice={choice} disabled={startClause(kit, section, choice) === undefined || clauses.length + (section === "ask" ? build.offers.length : build.asks.length) >= limits.maxClauses} onClick={() => { add(section, choice); }} type="button">{choiceName(choice)}</button></li>
                  ))}
                </ul>
              ) : null}
            </section>
          );
        })}
      </div>

      {build.demand ? (
        <section aria-labelledby="dip-attach" className="dip-section">
          <h4 id="dip-attach">{t("diplomacyScreen.demandOrders")}</h4>
          <p className="dip-note">{t("diplomacyScreen.demandLeaves")}</p>
          {canAttach.length === 0 && build.kept.length === 0 ? <p className="dip-note">{t("diplomacyScreen.demandNoOrders")}</p> : (
            <ul className="dip-list">
              {canAttach.map((entry) => {
                const on = build.attach.includes(entry.key);
                const target = "to" in entry.order ? entry.order.to : "mission" in entry.order && "territoryId" in entry.order.mission ? entry.order.mission.territoryId : undefined;
                return (
                  <li key={entry.key}>
                    <label className="dip-check">
                      <input checked={on} disabled={!on && build.attach.length + build.kept.length >= limits.maxAttachedOrders} onChange={() => { changeBuild((now) => ({ ...now, attach: on ? now.attach.filter((key) => key !== entry.key) : [...now.attach, entry.key] })); }} type="checkbox" />
                      <span>{target === undefined ? scenario.index.units.get(("unitId" in entry.order ? entry.order.unitId : "") as UnitId)?.name ?? "" : `${scenario.index.units.get(("unitId" in entry.order ? entry.order.unitId : "") as UnitId)?.name ?? ""}: ${placeName(scenario, target)}`}</span>
                    </label>
                  </li>
                );
              })}
            </ul>
          )}
          <p className="dip-note">{t("diplomacyScreen.demandMax", { max: limits.maxAttachedOrders })}</p>
          <label className="dip-field">
            <span>{t("diplomacyScreen.demandThreat")}</span>
            <select onChange={(event) => { const value = event.currentTarget.value; changeBuild((now) => ({ ...now, threat: value === "" ? undefined : (value as NonNullable<typeof now.threat>) })); }} value={build.threat ?? ""}>
              <option value="">{t("diplomacyScreen.demandThreatNone")}</option>
              {scenario.territories.map((territory) => <option key={territory.id} value={territory.id}>{territory.name}</option>)}
            </select>
          </label>
        </section>
      ) : null}

      <section aria-labelledby="dip-life" className="dip-section">
        <h4 id="dip-life">{t("diplomacyScreen.lifetimeHeading")}</h4>
        <div aria-labelledby="dip-life" className="dip-chips" role="group">
          {lifetimes(limits.maxLifetime).map((turns) => (
            <button aria-pressed={build.lifetime === turns} className="dip-chip" key={turns} onClick={() => { changeBuild((now) => ({ ...now, lifetime: turns })); }} type="button">{turnsWord(turns)}</button>
          ))}
        </div>
        <label className="dip-check">
          <input checked={build.secret} onChange={() => { changeBuild((now) => ({ ...now, secret: !now.secret })); }} type="checkbox" />
          <span>{t("diplomacyScreen.secret")}<span className="dip-button-note">{t("diplomacyScreen.secretHint")}</span></span>
        </label>
      </section>

      <section aria-labelledby="dip-plain" aria-live="polite" className="dip-section dip-plain">
        <h4 id="dip-plain">{t("diplomacyScreen.summaryHeading")}</h4>
        {summary.length === 0 ? <p className="dip-note">{t("diplomacyScreen.summaryEmpty")}</p> : (
          <>
            {summary.map((line, index) => <p key={index}>{line}</p>)}
            <p>{t("diplomacyScreen.summaryLasts", { turns: turnsWord(build.lifetime) })}</p>
          </>
        )}
      </section>

      {build.demand ? <p className="dip-note">{t("diplomacyScreen.demandWar", { side: names.join(", ") })}</p> : <Opinions body={body} onFix={fix} />}

      {refusal === undefined ? null : <p className="dip-refusal" role="alert">{refusalWords(scenario, refusal)}</p>}
      <RefusalLine />
      {act ? (
        <div className="dip-send">
          {build.demand ? null : <p className="dip-note">{t("diplomacyScreen.unmarked")}</p>}
          {build.amend === undefined ? null : <p className="dip-note">{t("diplomacyScreen.changesClear")}</p>}
          <button aria-disabled={refusal !== undefined || body.clauses.length === 0} className="dip-button" data-main onClick={sendIt} type="button">
            {build.demand ? t("diplomacyScreen.demandSend") : build.amend === undefined ? t("diplomacyScreen.send") : t("diplomacyScreen.sendChanges")}
          </button>
        </div>
      ) : <p className="dip-note">{t("diplomacyScreen.ended")}</p>}
    </div>
  );
}
