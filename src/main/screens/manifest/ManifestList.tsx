import { type JSX, useEffect, useRef } from "react";
import { useT } from "../../i18n/useT";
import "../../i18n/en/manifestScreen";
import { amountText } from "../../presentation/economy/amounts";
import type { ManifestContext } from "./context";
import { DetailPanel } from "./DetailPanel";
import { MarkIcon } from "./MarkIcon";
import type { ItemNode } from "../../presentation/screens/manifest/model";
import { spoken, stateLine } from "../../presentation/screens/manifest/words";

/**
 * The same items as a list, by branch: each row a real button that says its state, and opens
 * its details right under it. The way in for a screen reader, a keyboard and anyone who likes it plain.
 */
export function ManifestList({
  context,
  asked
}: {
  readonly asked: number;
  readonly context: ManifestContext;
}): JSX.Element {
  const t = useT();
  const { model, scenario, select, selected } = context;
  const open = useRef<HTMLLIElement>(null);
  // An item asked for from the report is brought into view.
  useEffect(() => {
    if (asked > 0) open.current?.scrollIntoView({ block: "nearest" });
  }, [asked, selected]);
  return (
    <div aria-label={t("manifestScreen.listLabel")} className="manifest-list" role="group">
      {model.lanes.map((lane) => (
        <section aria-label={lane.name} className="manifest-lane" key={lane.id}>
          <h3>{lane.name}</h3>
          <ul>
            {lane.items
              .flatMap((id): ItemNode[] => {
                const found = model.byId.get(id);
                return found === undefined ? [] : [found];
              })
              .map((node) => (
                <li data-open={selected === node.id} key={node.id} ref={selected === node.id ? open : undefined}>
                  <button
                    aria-expanded={selected === node.id}
                    aria-label={spoken(scenario, node)}
                    className="manifest-row"
                    data-manifest-item={node.id}
                    data-mark={node.mark}
                    onClick={() => {
                      select(selected === node.id ? undefined : node.id);
                    }}
                    type="button"
                  >
                    <MarkIcon mark={node.mark} />
                    <span className="manifest-row-text">
                      <span className="manifest-row-name">{node.item.name}</span>
                      <span className="manifest-row-state">{stateLine(scenario, node)}</span>
                    </span>
                    <span className="manifest-row-price">
                      {node.mark === "open" || node.mark === "locked" ? amountText(scenario, node.item.cost, ", ") : ""}
                    </span>
                  </button>
                  {selected === node.id ? <DetailPanel context={context} node={node} /> : null}
                </li>
              ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
