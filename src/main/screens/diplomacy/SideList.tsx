import { type JSX, type ReactNode, useMemo, useState } from "react";
import { useAppDispatch } from "../../hooks";
import { useT } from "../../i18n/useT";
import "../../i18n/en/diplomacyScreen";
import { draftsFor, markOf, type SideRow as Row, sideRows, stances } from "../../presentation/screens/diplomacy/model";
import { openDraft, openSide } from "./nav";
import { useDiplomacy } from "./context";
import { TalkEntries, Unread, useUnread } from "./chat/Entries";
import { HostReports } from "./chat/HostReports";
import { hasTalk, pairWith } from "../../presentation/screens/diplomacy/chat";
import { SideBadge, TrustBar } from "./parts";
import { sentences, sideNames, stanceWord, trustWords } from "../../presentation/screens/diplomacy/words";

/** The other sides, allied first and at war last, each one quiet row; then the treaties waiting on you. */
export function SideList(): JSX.Element {
  const t = useT();
  const dispatch = useAppDispatch();
  const { scenario, state, viewer } = useDiplomacy();
  const rows = useMemo(() => sideRows(scenario, state, viewer), [scenario, state, viewer]);
  const waiting = useMemo(() => draftsFor(state, viewer), [state, viewer]);
  return (
    <div className="dip">
      <TalkEntries />
      <HostReports />
      {waiting.length === 0 ? null : (
        <section aria-labelledby="dip-waiting" className="dip-section">
          <h3 id="dip-waiting">{t("diplomacyScreen.waitingHeading")}</h3>
          <ul className="dip-rows">
            {waiting.map((draft) => {
              const others = draft.parties.filter((id) => id !== viewer);
              return (
                <li key={draft.id}>
                  <button
                    aria-label={t("diplomacyScreen.draftRowLabel", {
                      mark: t(`diplomacyScreen.mark.${markOf(draft, viewer)}`),
                      others: sideNames(scenario, others),
                      terms: sentences(scenario, draft.clauses)
                    })}
                    className="dip-row"
                    data-draft={draft.id}
                    onClick={() => {
                      dispatch(openDraft(draft.id));
                    }}
                    type="button"
                  >
                    <span className="dip-row-text">
                      <span className="dip-row-name">{sideNames(scenario, others)}</span>
                      <span className="dip-row-note">{sentences(scenario, draft.clauses)}</span>
                    </span>
                    <span className="dip-mark" data-mark={markOf(draft, viewer)}>
                      {t(`diplomacyScreen.mark.${markOf(draft, viewer)}`)}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      <section aria-labelledby="dip-sides" className="dip-section">
        <h3 id="dip-sides">{t("diplomacyScreen.sidesHeading")}</h3>
        {stances.map((stance) => {
          const group = rows.filter((row) => row.stance === stance);
          if (group.length === 0) return null;
          // A long tail of neutral sides folds away, so the sides that matter are read first.
          const fold = stance === "neutral" && rows.length > foldFrom && group.length > 3;
          const list = (
            <ul className="dip-rows">
              {group.map((row) => (
                <li key={row.faction.id}>
                  <SideRow row={row} />
                </li>
              ))}
            </ul>
          );
          return (
            <div className="dip-group" data-stance={stance} key={stance}>
              {fold ? (
                <Fold count={group.length}>{list}</Fold>
              ) : (
                <>
                  <h4 className="dip-group-head">
                    {t("diplomacyScreen.groupHead", { count: group.length, stance: stanceWord(stance) })}
                  </h4>
                  {list}
                </>
              )}
            </div>
          );
        })}
      </section>
    </div>
  );
}

/** Past this many sides, the neutral ones fold. */
const foldFrom = 8;

function Fold({ children, count }: { readonly children: ReactNode; readonly count: number }): JSX.Element {
  const t = useT();
  const [open, setOpen] = useState(false);
  return (
    <>
      <h4 className="dip-group-head">
        <button
          aria-expanded={open}
          className="dip-fold"
          onClick={() => {
            setOpen(!open);
          }}
          type="button"
        >
          {t("diplomacyScreen.otherSides", { count })}
        </button>
      </h4>
      {open ? children : null}
    </>
  );
}

/** One side: a quiet row. Its trust is in its spoken name, and on the card. */
function SideRow({ row }: { readonly row: Row }): JSX.Element {
  const t = useT();
  const dispatch = useAppDispatch();
  const { scenario, viewer } = useDiplomacy();
  const unread = useUnread(pairWith(scenario, viewer, row.faction.id));
  const news = hasTalk(scenario) && unread > 0;
  const shared = [
    row.pacts === 0 ? "" : t("diplomacyScreen.pacts", { count: row.pacts }),
    row.treaties === 0 ? "" : t("diplomacyScreen.treaties", { count: row.treaties })
  ].filter((text) => text !== "");
  return (
    <button
      aria-label={[
        t("diplomacyScreen.rowLabel", {
          name: row.faction.name,
          stance: stanceWord(row.stance),
          trust: trustWords(row.trust)
        }),
        ...(shared.length === 0 ? [] : [t("diplomacyScreen.rowShared", { shared: shared.join(", ") })]),
        ...(news ? [t("chatScreen.unread")] : [])
      ].join(" ")}
      className="dip-row"
      data-side={row.faction.id}
      data-stance={row.stance}
      onClick={() => {
        dispatch(openSide(row.faction.id));
      }}
      type="button"
    >
      <SideBadge faction={row.faction} />
      <span className="dip-row-text">
        <span className="dip-row-note">
          <span className="dip-stance" data-stance={row.stance}>
            {stanceWord(row.stance)}
          </span>
          {shared.length === 0 ? null : (
            <span>
              {" "}
              {"\u00b7"} {shared.join(", ")}
            </span>
          )}
        </span>
      </span>
      <TrustBar trust={row.trust} />
      <Unread show={news} />
    </button>
  );
}
