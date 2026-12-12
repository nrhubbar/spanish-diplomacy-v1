import { type JSX, useMemo, useState } from "react";
import { BackButton } from "../../components/BackButton";
import { requireFaction } from "../../engine/lookup";
import { useAppDispatch } from "../../hooks";
import { useT } from "../../i18n/useT";
import "../../i18n/en/diplomacyScreen";
import type { Clause, FactionId } from "../../engine/types";
import { TalkButton } from "./chat/Entries";
import { BreachNote } from "./BreachNote";
import { useDiplomacy, useHeadingFocus } from "./context";
import {
  breachesOfLeaving,
  endable,
  historyWith,
  queuedFor,
  sharedPacts,
  sharedTreaties,
  rulesOf,
  stanceOf,
  trustIn
} from "../../presentation/screens/diplomacy/model";
import { openList } from "./nav";
import { warCaseLine } from "../../presentation/screens/diplomacy/warCase";
import { builderOpened } from "../../state/uiSlice";
import { demandBuild, treatyBuild } from "../../presentation/screens/diplomacy/starts";
import { IconWord, RefusalLine, SideBadge, TermsTable, TrustBar, useTreaty } from "./parts";
import {
  ledgerLine,
  pactTypeWord,
  sideNames,
  stanceWord,
  trustWords
} from "../../presentation/screens/diplomacy/words";

/** One side: how it stands, what you share, what moved its trust, and the way to propose a treaty. */
export function SideCard({ id }: { readonly id: FactionId }): JSX.Element {
  const t = useT();
  const dispatch = useAppDispatch();
  const { act, scenario, state, viewer } = useDiplomacy();
  const heading = useHeadingFocus<HTMLHeadingElement>();
  const faction = requireFaction(scenario, id);
  const rules = rulesOf(scenario);
  const trust = trustIn(scenario, state, id, viewer);
  const stance = stanceOf(scenario, state, viewer, id);
  const treaties = useMemo(() => sharedTreaties(state, viewer, id), [id, state, viewer]);
  const pacts = useMemo(() => sharedPacts(state, viewer, id), [id, state, viewer]);
  const history = useMemo(() => historyWith(state, viewer, id), [id, state, viewer]);
  const ending = useMemo(() => endable(state, viewer, id), [id, state, viewer]);
  const queued = useMemo(() => queuedFor(state, viewer), [state, viewer]);
  const warCase = useMemo(() => warCaseLine(scenario, state, viewer, id), [id, scenario, state, viewer]);
  const send = useTreaty();
  return (
    <div className="dip">
      <BackButton
        label={t("diplomacyScreen.back")}
        look="card"
        onBack={() => {
          dispatch(openList());
        }}
      />
      <header className="dip-head">
        <h3 ref={heading} tabIndex={-1}>
          <SideBadge faction={faction} />
        </h3>
        <p className="dip-stanceline">
          <span>{t("diplomacyScreen.stanceLine", { stance: stanceWord(stance), trust: trustWords(trust) })}</span>
          <TrustBar trust={trust} />
        </p>
      </header>
      <div className="dip-actions" data-stack>
        <TalkButton id={id} name={faction.name} />
      </div>
      {act ? (
        <div className="dip-actions" data-stack>
          <button
            className="dip-button"
            data-main
            onClick={() => {
              dispatch(builderOpened(treatyBuild([id])));
            }}
            type="button"
          >
            <IconWord icon="scroll-text" word={t("diplomacyScreen.propose")} />
          </button>
          {rules.limits.maxAttachedOrders === 0 ? null : (
            <button
              className="dip-button"
              data-quiet
              onClick={() => {
                dispatch(builderOpened(demandBuild(id)));
              }}
              type="button"
            >
              <IconWord icon="megaphone" word={t("diplomacyScreen.demand")} />
            </button>
          )}
        </div>
      ) : null}
      {warCase === undefined ? null : (
        <section aria-labelledby="dip-case" className="dip-section">
          <h4 id="dip-case">{t("diplomacyScreen.case.heading")}</h4>
          <p className="dip-note">{warCase.text}</p>
          {warCase.theirs === undefined ? null : <p className="dip-note">{warCase.theirs}</p>}
          {act && warCase.action !== undefined ? (
            <div className="dip-actions">
              <button
                className="dip-button"
                data-quiet={
                  warCase.action.request.drop === true || warCase.action.request.undo === true ? true : undefined
                }
                onClick={() => {
                  if (warCase.action !== undefined) send(warCase.action.request);
                }}
                type="button"
              >
                {warCase.action.label}
              </button>
            </div>
          ) : null}
        </section>
      )}
      <section aria-labelledby="dip-force" className="dip-section">
        <h4 id="dip-force">{t("diplomacyScreen.inForceHeading")}</h4>
        {treaties.length === 0 ? (
          <p className="dip-note">{t("diplomacyScreen.nothingInForce")}</p>
        ) : (
          <ul className="dip-list">
            {treaties.map((treaty) => (
              <Agreement
                key={treaty.id}
                id={treaty.id}
                note={t("diplomacyScreen.treatyUntil", { turn: treaty.endTurn })}
                queued={queued.find((entry) => entry.id === treaty.id)}
                clauses={treaty.clauses}
                endable={ending.treaties.includes(treaty)}
              />
            ))}
          </ul>
        )}
      </section>
      {pacts.length === 0 ? null : (
        <section aria-labelledby="dip-pacts" className="dip-section">
          <h4 id="dip-pacts">{t("diplomacyScreen.pactsHeading")}</h4>
          <ul className="dip-list">
            {pacts.map((pact) => (
              <Agreement
                key={pact.id}
                id={pact.id}
                note={t("diplomacyScreen.pactLine", {
                  members: sideNames(
                    scenario,
                    pact.members.filter((member) => member !== viewer)
                  ),
                  turn: pact.endTurn,
                  type: pactTypeWord(pact.type)
                })}
                queued={queued.find((entry) => entry.id === pact.id)}
                endable={ending.pacts.includes(pact)}
              />
            ))}
          </ul>
        </section>
      )}
      <RefusalLine />
      <section aria-labelledby="dip-history" className="dip-section">
        <h4 id="dip-history">{t("diplomacyScreen.historyHeading")}</h4>
        {history.length === 0 ? (
          <p className="dip-note">{t("diplomacyScreen.nothingHistory")}</p>
        ) : (
          <ul className="dip-list" data-history>
            {history.map((entry, index) => {
              const line = ledgerLine(scenario, entry);
              return (
                <li key={`${String(entry.turn)}-${String(index)}`}>
                  <span className="dip-turn">{line.turn}</span>
                  <span>{line.text}</span>
                  <span className="dip-change" data-sign={entry.change > 0 ? "up" : entry.change < 0 ? "down" : "same"}>
                    {line.change}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}

interface AgreementProps {
  readonly endable: boolean;
  readonly id: string;
  readonly note: string;
  readonly queued: { readonly how: "notice" | "now" } | undefined;
  /** The clauses of a treaty, shown as a table; a pact has none. */
  readonly clauses?: readonly Clause[];
}

/** A treaty or pact in force: its terms, and the ways to end it (a notice, or at once), each with its cost in words. */
function Agreement({ clauses, endable, id, note, queued }: AgreementProps): JSX.Element {
  const t = useT();
  const { act, scenario, state, viewer } = useDiplomacy();
  const send = useTreaty();
  const [asking, setAsking] = useState(false);
  const rules = rulesOf(scenario);
  const breaches = breachesOfLeaving(state, viewer, id);
  const notice = rules.trust.notice;
  return (
    <li className="dip-agreement">
      {clauses === undefined ? (
        <span className="dip-agreement-note">{note}</span>
      ) : (
        <TermsTable caption={note} clauses={clauses} scenario={scenario} />
      )}
      {queued !== undefined ? (
        <>
          <span className="dip-agreement-state" role="status">
            {queued.how === "notice"
              ? t("diplomacyScreen.noticeGiven", { turn: state.turnNumber + rules.trust.noticeTurns })
              : t("diplomacyScreen.leftNow")}
          </span>
          {act ? (
            <button
              className="dip-button"
              data-quiet
              onClick={() => {
                send({ agreementId: id, how: queued.how, kind: "end-agreement", undo: true });
              }}
              type="button"
            >
              <IconWord icon="undo-2" word={t("diplomacyScreen.takeBack")} />
            </button>
          ) : null}
        </>
      ) : endable && act ? (
        asking ? (
          <BreachNote
            breaches={breaches}
            confirm={t("diplomacyScreen.breachLeave")}
            onCancel={() => {
              setAsking(false);
            }}
            onGive={() => {
              setAsking(false);
              send({ agreementId: id, how: "now", kind: "end-agreement" });
            }}
            scenario={scenario}
            state={state}
          />
        ) : (
          <div className="dip-actions">
            <button
              className="dip-button"
              data-quiet
              onClick={() => {
                send({ agreementId: id, how: "notice", kind: "end-agreement" });
              }}
              type="button"
            >
              <IconWord icon="bell" word={t("diplomacyScreen.noticeButton")} />
              <span className="dip-button-note">{t("diplomacyScreen.noticeCost", { cost: notice })}</span>
            </button>
            <button
              className="dip-button"
              data-quiet
              onClick={() => {
                if (breaches.length === 0) send({ agreementId: id, how: "now", kind: "end-agreement" });
                else setAsking(true);
              }}
              type="button"
            >
              <IconWord icon="log-out" word={t("diplomacyScreen.leaveNow")} />
              <span className="dip-button-note">{t("diplomacyScreen.leaveNowCost")}</span>
            </button>
          </div>
        )
      ) : null}
    </li>
  );
}
