import { t } from "../../i18n";
import "../../i18n/en/common";

/** "one aircraft", "2 aircraft". */
export function aircraftCount(count: number): string {
  return t("common.aircraft", { count });
}
