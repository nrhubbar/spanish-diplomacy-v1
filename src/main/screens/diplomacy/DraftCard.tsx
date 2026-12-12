import { type JSX, useState } from "react";
import { BackButton } from "../../components/BackButton";
import { useAppDispatch, useAppSelector } from "../../hooks";
import { useT } from "../../i18n/useT";
import "../../i18n/en/diplomacyScreen";
import { useDiplomacy, useHeadingFocus } from "./context";
import { markOf } from "../../presentation/screens/diplomacy/model";
import { openList } from "./nav";
import { IconWord, RefusalLine, TermsTable, useTreaty } from "./parts";
import { builderOpened } from "../../state/uiSlice";
import { amendBuild } from "../../presentation/screens/diplomacy/starts";
import { placeName, sideNames, turnsWord } from "../../presentation/screens/diplomacy/words";

/**
 * A treaty waiting: its terms in words, who else is in it, your own mark and the buttons that set
 * it. A mark names the terms you read: if they change while the card is open, the marks wait
 * until you have read them again.
 */
export function DraftCard({ id }: { readonly id: string }): JSX.Element {
  const t = useT();
  const dispatch = useAppDispatch();
  const amended = useAppSelector((root) => root.ui.view.amendedDrafts);
  const { act, scenario, state, viewer } = useDiplomacy();
  const send = useTreaty();
  const heading = useHeadingFocus<HTMLHeadingElement>();
  const draft = state.diplomacy?.drafts.find((candidate) => candidate.id === id);
  const [read, setRead] = useState(draft?.revision ?? 0);
  if (draft === undefined) {
    return (
      <div className="dip">
        <BackButton
          label={t("diplomacyScreen.back")}
          look="card"
          onBack={() => {
            dispatch(openList());
          }}
        />
        <p className="dip-note">{t("diplomacyScreen.noWaiting")}</p>
      </div>
    );
  }
  const others = draft.parties.filter((party) => party !== viewer);
  const mine = draft.author === viewer;
  const demand = draft.ultimatum !== undefined;
  const mark = markOf(draft, viewer);
  const changed = draft.revision !== read;
  const threat = draft.ultimatum?.threat;
  const answer = (next: "refused" | "signed"): void => {
    send({ draftId: draft.id, kind: "mark-treaty", mark: next, revision: read });
  };
  const withdraw = (): void => {
    if (mine) {
      send({ draftId: draft.id, kind: "abandon-treaty" });
      dispatch(openList());
    } else send({ draftId: draft.id, kind: "mark-treaty", mark: "abandoned", revision: read });
  };
  return (
    <div className="dip" data-draft={draft.id}>
      <BackButton
        label={t("diplomacyScreen.back")}
        look="card"
        onBack={() => {
          dispatch(openList());
        }}
      />
      <h3 ref={heading} tabIndex={-1}>
        {demand
          ? t(mine ? "diplomacyScreen.yourUltimatum" : "diplomacyScreen.ultimatumDraft", {
              author: sideNames(scenario, [draft.author])
            })
          : t("diplomacyScreen.draftTitle")}
      </h3>
      <p className="dip-note">{t("diplomacyScreen.waitingFor", { others: sideNames(scenario, others) })}</p>
      {changed ? (
        <div className="dip-changed" role="alert">
          <p>{t("diplomacyScreen.changed")}</p>
          <button
            className="dip-button"
            onClick={() => {
              setRead(draft.revision);
            }}
            type="button"
          >
            <IconWord icon="eye" word={t("diplomacyScreen.readAgain")} />
          </button>
        </div>
      ) : amended.includes(draft.id) ? (
        <p className="dip-note" role="status">
          {t("diplomacyScreen.youChanged")}
        </p>
      ) : null}
      <section aria-labelledby="dip-terms" className="dip-section">
        <h4 id="dip-terms">{t("diplomacyScreen.termsHeading")}</h4>
        <TermsTable
          caption={t("diplomacyScreen.summaryLasts", { turns: turnsWord(draft.lifetime) })}
          clauses={draft.clauses}
          scenario={scenario}
        />
        {threat === undefined ? null : (
          <p className="dip-note">{t("diplomacyScreen.threatens", { place: placeName(scenario, threat) })}</p>
        )}
        {demand && mine ? <p className="dip-note">{t("diplomacyScreen.yourOrdersWait")}</p> : null}
      </section>
      <p className="dip-markline">
        <span>{t("diplomacyScreen.yourMark")}</span>
        <strong className="dip-mark" data-mark={mark}>
          {t(`diplomacyScreen.mark.${mark}`)}
        </strong>
      </p>
      <p className="dip-note">{t("diplomacyScreen.markVisible")}</p>
      <RefusalLine />
      {act ? (
        <div className="dip-actions" data-stack>
          {demand && mine ? null : (
            <>
              <button
                aria-pressed={mark === "signed"}
                className="dip-button"
                data-main
                disabled={changed}
                onClick={() => {
                  answer("signed");
                }}
                type="button"
              >
                <IconWord icon="check" word={t("diplomacyScreen.sign")} />
              </button>
              <button
                aria-pressed={mark === "refused"}
                className="dip-button"
                disabled={changed}
                onClick={() => {
                  answer("refused");
                }}
                type="button"
              >
                <IconWord icon="ban" word={t("diplomacyScreen.refuse")} />
              </button>
            </>
          )}
          {demand && !mine ? null : (
            <button
              className="dip-button"
              data-quiet
              onClick={() => {
                dispatch(builderOpened(amendBuild(draft, viewer)));
              }}
              type="button"
            >
              <IconWord icon="pencil" word={t("diplomacyScreen.changeTerms")} />
            </button>
          )}
          <button
            aria-pressed={mark === "abandoned"}
            className="dip-button"
            data-quiet
            onClick={withdraw}
            type="button"
          >
            <IconWord icon="undo-2" word={t("diplomacyScreen.withdraw")} />
          </button>
        </div>
      ) : null}
    </div>
  );
}
