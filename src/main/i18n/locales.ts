import type { MessageKey } from "./index";

/** A language's messages, by key. A key it leaves out reads in English. */
export type Translation = Readonly<Partial<Record<MessageKey, string>>>;

export type LocaleLoader = () => Promise<{ readonly default: Translation }>;

/**
 * The catalogs of languages other than English, each its own chunk, loaded the first time the
 * language is chosen: `fr: () => import("./fr")`. None ships yet.
 */
export const localeLoaders: Readonly<Partial<Record<string, LocaleLoader>>> = {};
