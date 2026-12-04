import { t } from "../i18n";
import "../i18n/en/pwa";

const KEY = "spanish-diplomacy.build.v1";

/**
 * True once after an update: the build this page carries (the commit stamped in its head) differs
 * from the one last seen on this device. The first visit only records the build. The worker takes
 * over on the launch after a release, so this is that launch's quiet "New version" note.
 */
export function updatedSinceLastVisit(storage: Pick<Storage, "getItem" | "setItem">, build: string | null): boolean {
  if (build === null || build === "") return false;
  const previous = storage.getItem(KEY);
  storage.setItem(KEY, build);
  return previous !== null && previous !== build;
}

/** The note's words, for the notification shelf. */
export function updateNoteText(): string {
  return t("pwa.updated");
}
