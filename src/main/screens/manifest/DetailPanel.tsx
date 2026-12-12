import { type JSX, useEffect, useId, useMemo, useRef } from "react";
import type { ItemId } from "../../engine/types";
import { useAppDispatch } from "../../hooks";
import { useT } from "../../i18n/useT";
import "../../i18n/en/manifestScreen";
import { glyphs } from "../../presentation/words/glyphs";
import { queueManifestOrder, removeFromPlan } from "../../state/gameActions";
import type { PlanKey } from "../../state/planning";
import { manifestPlanRefusal } from "../../state/planning/manifestRefusal";
import type { ManifestContext } from "./context";
import { type Choice, detailOf } from "../../presentation/screens/manifest/detail";
import { MarkIcon } from "./MarkIcon";
import type { ItemNode } from "../../presentation/screens/manifest/model";
import { stateLine } from "../../presentation/screens/manifest/words";

interface Props {
  /** On a narrow screen or in Large text the panel may be one row; `onCompact` folds it and unfolds it. */
  readonly compact?: boolean;
  readonly context: ManifestContext;
  readonly onCompact?: (compact: boolean) => void;
  readonly node: ItemNode;
}

/**
 * The detail panel: what a player reads before committing. The first rows say where the item
 * stands, what it costs and when it lands, and carry the one action, so they fit the phone's
 * four rows and a half; what it needs, gives, closes and opens follow. A refusal is said in place,
 * under the button that would have asked.
 */
export function DetailPanel({ compact = false, context, node, onCompact }: Props): JSX.Element {
  const t = useT();
  const dispatch = useAppDispatch();
  const id = useId();
  const { act, factionId, model, planned, scenario, select, state } = context;
  const detail = useMemo(
    () =>
      detailOf({
        act,
        factionId,
        judge: (order) => manifestPlanRefusal(scenario, state, factionId, planned, order),
        model,
        node,
        scenario,
        state
      }),
    [act, factionId, model, node, planned, scenario, state]
  );
  const { action } = detail;
  const panel = useRef<HTMLElement>(null);
  // Opening an item brings its action into view, scrolling the card only as far as that takes.
  useEffect(() => {
    const body = panel.current?.closest(".card-body");
    const button = panel.current?.querySelector("[data-primary]");
    if (body === null || body === undefined || button === null || button === undefined) return;
    const over = button.getBoundingClientRect().bottom + 12 - body.getBoundingClientRect().bottom;
    if (over > 0) body.scrollTop += over;
  }, [node.id]);
  const start = (choice: Choice): void => {
    if (choice.refusal === undefined)
      dispatch(queueManifestOrder({ factionId, itemId: node.id, kind: "manifest", slot: choice.slot }));
  };
  const takeBack = (slot: number): void => {
    dispatch(removeFromPlan([`manifest:${String(slot)}` as PlanKey]));
  };
  const facts = [
    detail.priceFree
      ? t("manifestScreen.paid")
      : detail.price === ""
        ? t("manifestScreen.priceNothing")
        : t("manifestScreen.price", { amount: detail.price }),
    node.progress > 0 && node.mark !== "done"
      ? t("manifestScreen.left", { turns: node.item.turns - node.progress })
      : t("manifestScreen.takes", { turns: detail.turns }),
    ...(node.mark === "done" ? [] : [t("manifestScreen.ready", { turn: node.readyTurn })])
  ];
  const lists = [
    { key: "gives", lines: detail.gives },
    { key: "closes", lines: detail.closes },
    { key: "opens", lines: detail.opens }
  ] as const;
  if (compact) {
    const first = action.kind === "start" ? action.choices[0] : undefined;
    const label =
      first === undefined || action.kind !== "start"
        ? ""
        : first.pauses === undefined
          ? t(action.resume ? "manifestScreen.resume" : "manifestScreen.start")
          : t("manifestScreen.switch");
    const reason = action.kind === "blocked" ? action.reason : first?.refusal;
    return (
      <section
        aria-labelledby={`${id}-name`}
        className="manifest-panel"
        data-compact="true"
        data-mark={node.mark}
        ref={panel}
      >
        <span className="manifest-compact-text">
          <strong id={`${id}-name`}>{detail.name}</strong>
          <span>{stateLine(scenario, node)}</span>
        </span>
        {first === undefined && action.kind !== "planned" ? null : (
          <button
            aria-describedby={reason === undefined ? undefined : `${id}-why`}
            aria-disabled={first?.refusal === undefined ? undefined : true}
            aria-label={action.kind === "planned" ? t("manifestScreen.takeBackLabel") : undefined}
            className="manifest-compact-button"
            data-primary
            onClick={
              first === undefined
                ? action.kind === "planned"
                  ? () => {
                      takeBack(action.slot);
                    }
                  : undefined
                : first.refusal === undefined
                  ? () => {
                      start(first);
                    }
                  : undefined
            }
            type="button"
          >
            {action.kind === "planned" ? t("manifestScreen.takeBack") : label}
          </button>
        )}
        <button
          className="manifest-compact-button"
          onClick={() => {
            onCompact?.(false);
          }}
          type="button"
        >
          {t("manifestScreen.more")}
        </button>
        {reason === undefined ? null : (
          <p className="manifest-refusal" id={`${id}-why`} style={{ gridColumn: "1 / -1" }}>
            {reason}
          </p>
        )}
      </section>
    );
  }
  const pauses = action.kind === "start" ? action.choices.flatMap((choice) => choice.pauses ?? []) : [];
  return (
    <section aria-labelledby={`${id}-name`} className="manifest-panel" data-mark={node.mark} ref={panel}>
      <header className="manifest-panel-head">
        <h3 id={`${id}-name`}>{detail.name}</h3>
        {onCompact === undefined ? null : (
          <button
            className="manifest-compact-button"
            onClick={() => {
              onCompact(true);
            }}
            type="button"
          >
            {t("manifestScreen.less")}
          </button>
        )}
        <button
          aria-label={t("manifestScreen.close")}
          className="manifest-panel-close"
          onClick={() => {
            select(undefined);
            focusItem(node.id);
          }}
          type="button"
        >
          <svg aria-hidden="true" className="manifest-icon" focusable="false" viewBox="0 0 24 24">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
      </header>
      <p className="manifest-state">
        <MarkIcon mark={node.mark} />
        <span>
          <strong>{stateLine(scenario, node)}</strong>
          {` ${glyphs.dot} ${facts.join(` ${glyphs.dot} `)}`}
        </span>
      </p>
      {action.kind === "start" || action.kind === "planned" ? (
        <div className="manifest-actions">
          {action.kind === "planned"
            ? [
                <div className="manifest-action" key="primary">
                  <button
                    aria-label={t("manifestScreen.takeBackLabel")}
                    className="secondary-button manifest-go"
                    data-primary
                    onClick={() => {
                      takeBack(action.slot);
                    }}
                    type="button"
                  >
                    {t("manifestScreen.takeBack")}
                  </button>
                  <p className="manifest-note">{t("manifestScreen.planned", { number: action.slot + 1 })}</p>
                </div>
              ]
            : action.choices.map((choice, at) => {
                const label =
                  choice.pauses === undefined
                    ? t(action.resume ? "manifestScreen.resume" : "manifestScreen.start")
                    : t("manifestScreen.switch");
                return (
                  <div className="manifest-action" key={at === 0 ? "primary" : choice.slot}>
                    <button
                      aria-describedby={choice.refusal === undefined ? undefined : `${id}-no-${String(choice.slot)}`}
                      aria-disabled={choice.refusal === undefined ? undefined : true}
                      {...(choice.pauses === undefined || action.choices.length === 1
                        ? {}
                        : { "aria-label": t("manifestScreen.switchWith", { item: choice.pauses }) })}
                      className="main-button manifest-go"
                      data-primary
                      onClick={
                        choice.refusal === undefined
                          ? () => {
                              start(choice);
                            }
                          : undefined
                      }
                      type="button"
                    >
                      {label}
                    </button>
                    {choice.refusal === undefined ? null : (
                      <p className="manifest-refusal" id={`${id}-no-${String(choice.slot)}`}>
                        {choice.refusal}
                      </p>
                    )}
                  </div>
                );
              })}
          {pauses.length === 0 || action.kind === "planned" ? null : (
            <p className="manifest-note" key="pauses">
              {action.choices.length === 1
                ? t("manifestScreen.pausesOne", { item: pauses[0] ?? "" })
                : t("manifestScreen.pausesPick")}
            </p>
          )}
        </div>
      ) : null}
      {action.kind === "blocked" ? (
        <p className="manifest-refusal" role="note">
          {action.reason}
        </p>
      ) : null}
      {action.kind === "none" && action.note !== undefined ? <p className="manifest-note">{action.note}</p> : null}
      <p className="manifest-description">{detail.description}</p>
      <div className="manifest-lists">
        <section aria-labelledby={`${id}-needs`}>
          <h4 id={`${id}-needs`}>{t("manifestScreen.needs")}</h4>
          {detail.needs.length === 0 ? (
            <p className="manifest-note">{t("manifestScreen.needsNone")}</p>
          ) : (
            <ul className="manifest-needs">
              {detail.needs.map((need) => (
                <li data-met={need.met} key={need.text}>
                  <svg aria-hidden="true" className="manifest-icon" focusable="false" viewBox="0 0 24 24">
                    <path d={need.met ? "M4 12.5l5 5L20 6.5" : "M6 6l12 12M18 6L6 18"} />
                  </svg>
                  <span>{need.text}</span>
                  <span className="visually-hidden">
                    {need.met ? t("manifestScreen.metYes") : t("manifestScreen.metNo")}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
        {lists.map(({ key, lines }) =>
          lines.length === 0 ? null : (
            <section aria-labelledby={`${id}-${key}`} key={key}>
              <h4 id={`${id}-${key}`}>{t(`manifestScreen.${key}`)}</h4>
              <ul>
                {lines.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </section>
          )
        )}
        {detail.notes.map((note) => (
          <p className="manifest-note" key={note}>
            {note}
          </p>
        ))}
      </div>
    </section>
  );
}

/** Puts the keyboard back on the item's own button, so closing the panel loses no place. */
export function focusItem(itemId: ItemId): void {
  queueMicrotask(() => {
    Array.from(document.querySelectorAll<HTMLElement>("[data-manifest-item]"))
      .find((element) => element.dataset["manifestItem"] === itemId)
      ?.focus();
  });
}
