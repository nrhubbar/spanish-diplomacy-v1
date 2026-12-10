# The words (`src/main/i18n`)

Every string a player reads comes from a catalog here. It is our own small framework, not a library: the initial script is near its gzip budget (`project/budgets.json`).

## API

```ts
t(key, params?)            // the text for a key, filled. A missing key reads as itself.
useT()                     // t for a component; renders again when the language changes (./useT.ts)
setLocale(locale)          // switches language, loading its catalog first (English needs none)
formatNumber(value, opts?) // "1,480"; { style: "percent" } gives "50%"
formatList(items)          // "A, B and C"
messageArguments(key)      // the value names a message uses, for code that picks among lines
addMessages(catalog)       // how an area catalog joins the table (en/<area>.ts only)
```

`presentation/` calls `t` and returns strings. Components call `useT()`. Presentation never imports `useT` (ESLint fence).

## Catalogs

- One file per area: `en/<area>.ts`, a plain `as const` object passed to `addMessages`. Areas so far: `air`, `battle`, `common`, `dispatch`, `report`, `rules`.
- Keys are flat strings, `area.name` or `area.group.name` (`report.held`, `dispatch.dugIn.3`). The prefix is the file's name (tested).
- A new area: add the file, then add `typeof <area>` to `en/index.ts`, which is where `MessageKey` comes from.
- **A module that uses an area's keys imports that area**, as a side effect: `import "../i18n/en/report";`. That is how the words load in the same chunk as the code that shows them, instead of all English landing in the initial script. `src/test/i18n/catalogs.test.ts` fails when a module uses a key without importing its area.
- Write keys as literals. A computed key (`` `report.${kind}` ``) defeats the type and the import check. Map codes to keys in a `satisfies Record<..., MessageKey>` table instead (`battleAir.ts`, `bandKeys`).
- An object built at module load cannot hold translated text: it would not change with the language. Use a getter (`outcomeText.ts` titles, `raidResultNames` in `systemText/air.ts`) or a function.

## Messages

- `{name}` placeholders. A number is formatted for the language (`1480` reads "1,480"). Pass a string for a number that is not a quantity: a table column, a signed modifier ("+2"), an id.
- Plurals: `{count, plural, =0 {No units} one {# unit} other {# units}}`. `#` is the formatted count. Every plural needs `other` (tested). Branches may hold placeholders and whole clauses.
- A value left out stays in the text as `{name}`, so a mistake shows instead of crashing a screen.
- One key per sentence, or per line. Don't build sentences from fragments: a translator must see the whole thing. Joining whole sentences with a space, and names with `formatList`, is fine.
- Side names take no article: scenario names vary ("the French Empire", but "Denmark and Norway"). A report row sits under its side's heading, so it names no side unless the side is the news.
- Words: `glossary.md`. Voice: `project/milestones/milestone-4-ideation/research/02-text-audit.md`, section 6.

## Other languages

- `locales.ts` maps a language to a lazy `import()` of its whole catalog (`Translation`: any subset of keys; the rest read in English). Add the language to `Locale` in `index.ts` when it ships. None ships yet; `src/test/i18n/i18n.test.ts` proves the path with a test-only German.
- When the last of two overlapping `setLocale` calls finishes, it wins.
- Still to do when a language ships: set `<html lang>`, and call `useT()` high in the tree (the app shell) so screens built from presentation strings render again.

## The lint rule

`visibleEnglish` in `eslint.config.js` (an **error**): `no-restricted-syntax` flags JSX text with letters, literals or template text written as a child (`{"..."}`), and those given to `aria-label`, `title`, `placeholder` or `alt`. A call's arguments (`t("...")`, `t(cond ? "a" : "b")`), an object's values and comparisons are not text. It reads `.tsx` only: presentation `.ts` files keep to the catalogs by review.

## Conventions learnt in the sweep

- An amount of nothing is `nothingText()` (`presentation/economy/amounts.ts`); compare against it, never against the English word.
- A table of words built at module load holds keys (`labels` in `map/MapLegend.tsx`, `toneLabels` in `notifications/NotificationShelf.tsx`) or getters (`layerLabels`, `raidResultNames`, report group headings in `screens/report/groups.ts`).
- A class component cannot use hooks: it calls `t` when it renders (`components/ErrorBoundary.tsx`).
- Areas: `app` (screens around a game, header chips), `common` (shared words loaded at start: modifiers, works, effects), `refusals` (keyed by refusal code), `shell`, `card`, `orders`, `feedback`, `summary`, `report`, `battle`, `air`, `dispatch`, `rules`.
- Initial chunk: 147.82 kB after phase 1, 136.06 on `m4r1` after the redesign, 139.04 after the sweep.
