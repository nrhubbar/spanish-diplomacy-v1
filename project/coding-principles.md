# Coding Principles

## Product Direction

- Build a browser-based simultaneous-orders strategy game inspired by Diplomacy and board wargames.
- Prioritize a small playable vertical slice over broad simulation scope.
- Keep the rules engine as the source of truth; UI collects and explains decisions.
- Keep resolution deterministic for a given game seed: every roll comes from the injected `RollSource`.
- Treat scenario data as explicit, readable source material for maps, factions, units, victory, and special rules.

## Architecture

- Use TypeScript with strict type enforcement.
- Keep build, test, and config files at the repository root.
- Keep source code under `src/main`, unit tests under `src/test`, Playwright tests under `e2e`, static entry assets under `assets`, and generated output under `build`.
- Prefer common React project conventions unless there is a clear project-specific reason not to.
- Use proven libraries for common application infrastructure, such as routing, state management, testing, and browser tooling.
- Prefer commonly used packages with active maintenance and compatible peer dependencies.
- Use the latest stable or LTS package versions unless a known compatibility issue requires pinning older versions.

## React And State

- Use React Router for screen routing; do not hand-roll route switches with conditional view logic.
- Use Redux Toolkit for shared app state and middleware.
- Keep screens and meaningful components in their own files.
- Keep components focused on rendering and user interaction.
- Use typed Redux hooks instead of repeating app dispatch and selector types.
- Prefer dependency injection where it keeps code testable, such as store creation with optional preloaded state.
- Use app-level notification state for info, warning, and error messages instead of ad hoc alerts.
- Keep one feedback boundary: inline messages answer the player's current form or map action, next to the control that caused it; the notification shelf carries app-level events (load failures, caught render errors, renderer fallbacks). No action emits both.
- Route from session state in one place (`routeForSession` and the session guard); screens dispatch intent and never navigate after a state change.

## Engine And Game Logic

- Keep rules logic pure and independently testable outside React, browser APIs, and persistence.
- Layers, lowest first: `engine`, `ai` and `scenarios`, `game`, `presentation`, `assets`, `state`, `components`, `map`, `screens`. A layer imports only itself and layers below it; ESLint enforces this. `tsconfig.core.json` compiles the layers a server runs without browser types.
- The engine, the game service and Redux state explain in codes, never in sentences; `presentation` words them.
- `src/main/game` is the authority on a game: who may order what, when a turn resolves, and what each player is sent. Screens reach it only through `GameClient`. A player's copy holds no seed, no hidden balances and no one else's orders.
- Parse what players send once, where it arrives (`game/commandSchema.ts`); past there, trust its shape.
- Prefer functions, discriminated unions, explicit data structures, and immutable inputs.
- Avoid premature generic abstractions.
- Validate orders through the engine, not the UI.
- Represent maps and scenarios with data first; visual layers should bind back to stable territory and sub-territory IDs.
- Scenarios and maps are JSON packages defined by `project/specs/`; code contains no scenario-specific ids, and a new scenario needs no code changes unless it needs a new ruleset.
- Validate package data once, at the loader; code past the loader trusts its types and uses `require*` lookups instead of defensive fallbacks.
- Prefer deterministic tests for movement, validation, combat, control updates, and turn resolution.

## Testing And Quality

- Maintain the coverage gate in `vitest.config.ts`: 93 percent for branches, 92 for functions, lines, and statements.
- Add unit tests for core logic and integration tests for user-visible flows. Keep tests loose: assert the rule or the outcome a player or caller relies on, not every side effect, call order or internal step, and not pinned English (use catalog keys). A test that breaks on a harmless change is a cost; loosen or delete it.
- Use Playwright for browser behavior and routing smoke tests.
- Keep Playwright screenshots and traces under `build/e2e`.
- Inspect relevant desktop and mobile Playwright screenshots when developing visual features.
- Run `npm run verify` (lint, typecheck, unit tests with coverage, build, and Playwright) before claiming implementation work is complete. Use `npm run e2e:capture` for fast visual review while iterating, and refresh visual baselines only in a commit that reviews new baselines. Baselines are Chromium renders from the Linux container CI uses (`npm run e2e:baselines`, which needs Docker, or the "Update visual baselines" GitHub workflow). `npm run verify:linux` runs the whole of `verify` in that container.
- Keep generated artifacts out of git, including dependency folders, coverage, test results, and build output.

## UX Direction

- Make the first playable version easy to start and understand without reading a manual.
- Teach through affordances, validation, previews, tooltips, and clear summaries.
- Start with abstract SVG-compatible map interactions so richer map art can replace the geometry later.
- Favor a board-game feel over a generic SaaS dashboard.
- Keep UI controls familiar, accessible, and testable.

## Git And Documentation

- Use short Conventional Commit messages.
- Keep commit scope focused.
- Prefer ASCII characters in source and docs unless non-ASCII text is necessary. UI glyphs live in `src/main/presentation/words/glyphs.ts` as escapes.
- Keep root docs concise and human-facing.
- Put AI steering, milestone specs, planning, and health notes under `project/`.
