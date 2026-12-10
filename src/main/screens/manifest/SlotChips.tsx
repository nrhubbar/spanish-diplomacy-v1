import type { JSX, ReactNode } from "react";
import { useT } from "../../i18n/useT";
import "../../i18n/en/manifestScreen";
import type { ManifestContext } from "./context";
import { markWord } from "../../presentation/screens/manifest/words";

/** The slots at the top: what each holds and how far it is; tap a full one to open its details. A second slot says in one line how to get it. */
export function SlotChips({
  aside,
  context
}: {
  readonly aside: ReactNode;
  readonly context: ManifestContext;
}): JSX.Element {
  const t = useT();
  const { model, scenario, select } = context;
  return (
    <div className="manifest-slots-block">
      <div className="manifest-top">
        <ul aria-label={t("manifestScreen.slotsLabel")} className="manifest-slots">
          {model.slots.map((slot) => {
            const node = slot.itemId === undefined ? undefined : model.byId.get(slot.itemId);
            const name = t("manifestScreen.slot", { number: slot.slot + 1 });
            if (node === undefined) {
              return (
                <li
                  aria-label={t("manifestScreen.slotEmptyLabel", { slot: name })}
                  className="manifest-slot"
                  data-empty
                  key={slot.slot}
                >
                  <span className="manifest-slot-name">{name}</span>
                  <span className="manifest-slot-item">{t("manifestScreen.slotEmpty")}</span>
                </li>
              );
            }
            const work = slot.planned
              ? t("manifestScreen.slotPlanned")
              : t("manifestScreen.slotWork", { done: node.progress, turns: node.item.turns });
            return (
              <li className="manifest-slot" data-planned={slot.planned} key={slot.slot}>
                <button
                  aria-label={t("manifestScreen.slotOpen", {
                    item: node.item.name,
                    slot: name,
                    status: `${markWord(node.mark, scenario, node)}, ${work}`
                  })}
                  aria-pressed={context.selected === node.id}
                  className="manifest-slot-button"
                  data-manifest-slot={slot.slot}
                  onClick={() => {
                    select(node.id);
                  }}
                  type="button"
                >
                  <span className="manifest-slot-name">{name}</span>
                  <span className="manifest-slot-item">{node.item.name}</span>
                  <span className="manifest-slot-work">{work}</span>
                </button>
              </li>
            );
          })}
        </ul>
        {aside}
      </div>
      {model.slotBuilding === undefined || context.selected !== undefined ? null : (
        <p className="manifest-note">{t("manifestScreen.secondSlot", { building: model.slotBuilding })}</p>
      )}
    </div>
  );
}
