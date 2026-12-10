import type { JSX } from "react";
import type { Scenario } from "../../engine/types";
import { useAppDispatch, useAppSelector } from "../../hooks";
import { useT } from "../../i18n/useT";
import "../../i18n/en/buy";
import "../../i18n/en/card";
import "../../i18n/en/orders";
import { everyoneElse, orderGroups, stillToDo, type TodoOpen } from "../../presentation/orders/orderList";
import { record } from "../../telemetry";
import { useCanChangeOrders } from "../online/OnlineContext";
import { endTurn, removeFromPlan, reopenOrders } from "../../state/gameActions";
import { planOrders, type PlanningSession } from "../../state/planning";
import type { CardContent } from "../shell/CardHost";
import { FeedbackLine } from "./FeedbackLine";
import { ActionRow } from "./ActionRows";
import { PickList, type PickRow, RemoveButton } from "./PickList";

interface OrdersProps {
  /** Opens the card a Still to do row is about. */
  readonly onOpen: (open: TodoOpen) => void;
  /** Opens the side's Production card. */
  readonly onOpenProduction?: () => void;
  readonly scenario: Scenario;
  readonly session: PlanningSession;
}

/**
 * The one list of orders. Still to do at the top, each row opening its
 * place; then every order given, a group move as one row, each with Remove; then what everyone
 * else will do. The turn ends from here, with Send orders.
 */
function OrdersList({ onOpen, onOpenProduction, scenario, session }: OrdersProps): JSX.Element {
  const t = useT();
  const dispatch = useAppDispatch();
  const dugIn = useAppSelector((state) => state.standing.dugIn);
  const {
    draft,
    factionId,
    game: { state }
  } = session;
  const planned = planOrders(draft.plan);
  const sent = session.game.ready.includes(factionId);
  const todo = sent ? [] : stillToDo(scenario, state, factionId, planned, new Set(dugIn));
  const groups = orderGroups(scenario, state, factionId, draft.plan.entries);
  const others = everyoneElse(scenario, state, factionId, planned);
  return (
    <div className="orders-list">
      {/* What Remove did beyond its row (an Air Support cancelled with its attack), or the host's refusal of the orders sent. */}
      <FeedbackLine only={["support-cancelled", "refused", "held-back"]} scenario={scenario} session={session} />
      {todo.length === 0 ? null : (
        <section className="card-section" data-section="todo">
          <h3 className="card-heading">{t("orders.stillToDo")}</h3>
          <PickList
            label={t("orders.stillToDo")}
            rows={todo.map((row): PickRow => {
              const { open } = row;
              return {
                icon: open === undefined ? "orders" : "order",
                id: row.id,
                ...(open === undefined
                  ? {}
                  : {
                      onPick: () => {
                        onOpen(open);
                      }
                    }),
                title: row.text
              };
            })}
          />
        </section>
      )}
      {groups.length === 0 ? (
        <p className="card-note">{t("orders.none")}</p>
      ) : (
        groups.map((group) => (
          <section className="card-section" key={group.kind}>
            <h3 className="card-heading">{group.label}</h3>
            <PickList
              label={group.label}
              rows={group.rows.map((row): PickRow => ({
                ...(sent
                  ? {}
                  : {
                      actions: (
                        <RemoveButton
                          label={t("card.remove")}
                          name={t("card.removeNamed", { name: row.title })}
                          onRemove={() => dispatch(removeFromPlan(row.keys))}
                        />
                      )
                    }),
                detail: row.detail,
                id: row.id,
                ...(row.odds === undefined ? {} : { odds: row.odds }),
                title: row.title
              }))}
            />
          </section>
        ))
      )}
      {onOpenProduction === undefined || sent ? null : (
        <ActionRow
          row={{ icon: "build", id: "production", label: t("buy.productionTitle"), onPress: onOpenProduction }}
        />
      )}
      {others.length === 0 ? null : (
        <section className="card-section" data-section="others">
          <h3 className="card-heading">{t("orders.everyoneElse")}</h3>
          <ul aria-label={t("orders.everyoneElse")} className="plain-list others-list">
            {others.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function SendOrders({ sent }: { readonly sent: boolean }): JSX.Element | null {
  const t = useT();
  const dispatch = useAppDispatch();
  const canChange = useCanChangeOrders();
  if (sent && !canChange) return null;
  if (sent)
    return (
      <ActionRow
        row={{
          icon: "send",
          id: "change",
          label: t("orders.change"),
          main: true,
          onPress: () => {
            dispatch(reopenOrders());
          }
        }}
      />
    );
  return (
    <ActionRow
      row={{
        icon: "send",
        id: "send",
        label: t("orders.sendOrders"),
        main: true,
        onPress: () => {
          record("turn-sent");
          dispatch(endTurn());
        }
      }}
    />
  );
}

/** The Orders card for the card host (End turn opens it; Send orders is its last button). */
export function ordersCard(props: OrdersProps, title: string): CardContent {
  return {
    body: <OrdersList {...props} />,
    footer: <SendOrders sent={props.session.game.ready.includes(props.session.factionId)} />,
    tall: true,
    title
  };
}
