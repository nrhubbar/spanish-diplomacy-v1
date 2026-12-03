import { useSyncExternalStore } from "react";
import { currentTranslator, subscribe, type t } from "./index";

/**
 * `t` for a component, which renders again when the language changes. The one React piece of
 * the text layer: presentation never imports it.
 */
export function useT(): typeof t {
  return useSyncExternalStore(subscribe, currentTranslator, currentTranslator);
}
