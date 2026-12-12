import type { Translation } from "../../../main/i18n";

/** A test-only language: proves a catalog loads lazily, wins over English, and falls back to it for keys it lacks. */
const de: Translation = {
  // Drops the city, so a choice made from this language's placeholders would pick it where English would not.
  "dispatch.dugIn.city": "Barrikaden sperren die Zugänge.",
  "report.held": "{unit} hielt.",
  "shell.more.title": "Menü"
};

export default de;
