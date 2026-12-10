# The app (`src/main`)

## First load and the game

The Start, Settings and Credits screens load without the game. First load is the shell: React, the router, the store's skeleton (`state/shellStore.ts`), those screens, the display and sound settings, the install code, and the `home`, `shell` and `pwa` words. Everything a running game needs (engine, AI, schemas and loader, registry, presentation, the map, the host, the game's reducers) comes in through `loadGame()` (`runtime/seam.ts`, game side `runtime/install.ts`).

`loadGame()` runs when a game is created, resumed or joined (Create game, Show me how, Play online, a link into a game route), and in idle time after Start has painted (`warmGame`). `npm run budgets:check` and `src/test/runtime/firstLoad.test.ts` fail if `engine/`, `ai/`, `scenarios/schema/`, `scenarios/loader*`, `presentation/`, `map/`, `remote/`, `tutorial/` (beyond `eligibility`, `memory`, `slice`) or `zod` reach first load.

## How to add a catalog

1. Add `i18n/en/<area>.ts` (keys prefixed `<area>.`) and `typeof <area>` to `i18n/en/index.ts`.
2. Import it, as a side effect, in each module that uses its keys; it loads with the code that shows it (`src/test/i18n/catalogs.test.ts` checks).
3. Words a first screen shows go in `home`; words of the game go in your own area and are only imported by game modules.

## How to add a lazy feature (or a game feature that must stay out of first load)

1. Put it under the game: import it from `runtime/install.ts`'s side, from a screen that loads with the game, or behind its own `import()` (as `remote/`, `tutorial/Tutorial`).
2. A shell module (`app.tsx`, `screens/StartScreen.tsx`, `state/shellStore.ts` and what they import) may import only types from it (`import type`), never values. A slice that needs engine code is added in `state/store.ts`'s `createRootReducer`, not in `shellReducers`.
3. Build, then `npm run budgets:check`: "first load holds the shell only" names the file that dragged it in. A new route to a game screen waits on `loadGame()` (see `OnlineRoutes` in `app.tsx`).
