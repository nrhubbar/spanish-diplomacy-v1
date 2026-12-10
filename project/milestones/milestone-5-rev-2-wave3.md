# Milestone 5 Revision 2: wave 3 cards

**2026-12-10.** The feature cards (`menu`, `lobby`, `tutorial`, `e2e`) from `milestone-5-rev-2-tasks.md`, planned so that a Sonnet worker can build each one without making design calls. Read this file together with the tasks doc (its worker rules, gates and commit format apply), `CLAUDE.md` and `project/coding-principles.md`.

Wave 2 (`ui`) is still moving screen code. Screen files are named here by role (the Start screen, the Lobby). Screen-side steps describe behaviour and strings, never line numbers. Use wave 2's shared `BackButton`, its `useRemoteAction` hook and its Redux `ui` slice where they fit.

## Order

| Step | Cards | Starts after |
|---|---|---|
| 3a, in parallel | `menu`, `lobby-server`, `tutorial-scenario` | `ui` merged into `m5r2` |
| 3b, in parallel | `lobby-screen`, `tutorial-guide` | `lobby-screen`: `menu`, `lobby-server` and `tutorial-scenario` merged (it adds the click to Setup's Start). `tutorial-guide`: `tutorial-scenario` merged |
| 3c | `e2e` | every card above merged |

The `lobby` and `tutorial` cards are each split in two: one part for the rules and data, one for the screens. Every card runs on **Sonnet**. No part needs Opus. If the `tutorial-guide` machine (step 2 of that card) fails review twice, the coordinator may rerun just that step on Opus.

## Decisions made here (with reasons)

| # | Decision | Reason |
|---|---|---|
| D1 | The menu music is **A Dragon's Lullaby**, looped. | The smallest of the four files (167 s), so the least is downloaded before a game. M3 allows any of the four. |
| D2 | The click has no setting of its own. It plays at the Effects level. | M4 says "at the Effects level". The mockup's "Button clicks" row was not chosen. |
| D3 | The Start screen keeps its kicker and title and loses the line of copy. A speaker button (mute music) sits in its top corner, as in all three menu mockups. | Five buttons have to fit a phone held sideways (M1). Music now plays on the menu, so muting it has to be one tap away. |
| D4 | The credits heading is **Icons**, not "Icons and fonts". | The game ships no font files (it uses system fonts), and no heading contains "and". |
| D5 | Ready is stored on the record as `ready?: readonly FactionId[]`, not on `Seat`. | The member-row stamp in `dynamoWrites.ts` hashes `record.seats`. A ready toggle must not rewrite every member row. |
| D6 | **The host's Start counts as the host's Ready.** Start is enabled once every other person is ready. The host's row shows "Host". | One tap fewer. Single-player and host-only tests keep working. O2 holds, because the host is ready when they press Start. |
| D7 | A person may hold one side in a lobby and switch with one tap (`move: true` on AssociateSeat). Several seats per person (a shared device) still work without `move`. | "Changing side clears Ready" (O2) needs an atomic switch. Leave followed by Take could lose the side to someone else in between. |
| D8 | A lobby message is written as its side (the faction). A line stays with that side even if a different person takes the side later. | Chat is faction-authored throughout the engine. O4 requires the same channel to carry on into the game. |
| D9 | Lobby chat is the table channel only. The other talk commands are refused in the lobby with `not-started`. | Players have nothing else to talk about before a board exists. |
| D10 | A join (by link or by typed code) to a game still in its lobby takes the first open side automatically and opens the lobby. Sides are chosen in the lobby. | "Deeplink players into the lobby" (owner note 1). |
| D11 | The tutorial package copies `scenario.json` only. Its `map` points at `../spanish-civil-war-1936/map.json`. It carries `"listed": false`. | T1 ("full copy, edited") is about the rules document. The registry resolves `..` already. `listed` keeps the tutorial out of Setup, New game, the server and the production smoke test's list of two options. |
| D12 | `tutorialScenarioId` stays a constant in `tutorial/eligibility.ts` and now names `spanish-civil-war-1936-tutorial`. | The Start screen starts the tutorial before the registry has loaded, and the constant already exists. |
| D13 | The Republic's goal is to hold **Sevilla** (`seville`) and **Córdoba** (`cordoba`). | Both are held by the South in Andalucía, where the Republic already holds Málaga and has a regiment. Cartagena (Murcia) and Badajoz are next door, and Madrid is two moves away. A peace with the North (T2) frees Madrid's units, which face the North in Castilla y León, to go south. A North city could not be a goal while that peace holds. |
| D14 | "Never attack" is a profile field, `stance: "hold"`, enforced by one filter after all the planners run. The North keeps no unit in ground it shares with the Republic, and the stored attacker in Andalucía becomes the Republic. | Weights alone still allow walking into empty ground and flying raids. Standing battles attack every turn with no orders. A North unit left in shared ground would start a crisis (an untaught rule) as soon as the peace is signed, because sides at peace may not share a contested territory. |
| D15 | The +3 uses a new modifier condition, `when: "always"`. | Today's only condition (`holds-controlled-city`) would give nothing in an attack on ground with no city held. T5 is unconditional. |
| D16 | Lessons fire on the problem they solve. Farms and the Manifest also have a fallback turn (4), so they are seen by turn 5 whatever the player does. Air Support, peace and the march follow from the board: an attack in Andalucía, the North next to Madrid, and the peace in force. | T2 says lessons follow the problem. A player who never recruits never runs short of men, but must still see farms. |
| D17 | The lobby uses the O1 tabs (Sides, Chat) at every width, not only on phones. | One layout to build and test, and the lobby card is at most 46rem wide anyway. |

## Owner question

**Q1 (answered yes, 2026-12-10).** The `menu` card changes the production smoke test's locator (`e2e/production.spec.ts`, line 16) from "Create game" to "Local". The smoke test and baselines are no longer owner-gated: cards update them as screens change.

**Visual baselines.** The new screens' Linux baselines come from CI's "Update visual baselines" workflow when the revision ships (skill: `ship-milestone`), unless the `e2e` card could render them with Docker.

---

## Card `menu` (Sonnet)

**Owns:**
- The Start, Settings and Credits screens. Not the Setup screen: `tutorial-scenario` edits it in the same step, and `lobby-screen` adds Setup's click later.
- `src/main/screens/shell/ScenarioSources.tsx`, which is deleted or moved into Credits.
- `src/main/screens/online/PlayOnline.tsx`
- `src/main/components/icons/lucide.tsx` (new), `src/main/components/MenuButton.tsx` (new), `src/main/components/usePointerKind.ts` (new), and the shared `BackButton` (click only).
- `src/main/pwa/InstallButton.tsx` and the `pwa.installShort` key.
- `src/main/audio/`, `src/main/state/audioSlice.ts` (one action).
- `src/main/i18n/en/home.ts`
- `scripts/licences.ts` (new), `vite.config.ts`
- `assets/audio/effects/click-a.mp3` (new), `assets/audio/ATTRIBUTION.md`, `scripts/audio/build-effects.ts` (one table row).
- The start-screen styles: `_screens.scss`, `_pwa.scss`, and a new `_credits.scss`.
- The tests under `src/test/audio/`, `src/test/scripts/`, `src/test/ui/` and `src/test/app/` that the label change breaks.
- `e2e/menu.spec.ts` (new). The "Create game", "Show me how" and "Play online" locators in `e2e/` (`turn.ts`, `capture.spec.ts`, `acceptance.spec.ts`, `chat.spec.ts`, `goalsFixture.ts`, `performance.spec.ts`, `pwa.spec.ts`, `visual.spec.ts`, `sound.spec.ts`, and line 57 of `online.spec.ts`).

**Don't touch:**
- `e2e/production.spec.ts` (Q1).
- The Lobby and Join screens.
- `src/main/tutorial/`
- `e2e/tutorial*.spec.ts`
- `e2e/baselines/`
- `src/main/game/`, `src/main/server/`

### Build steps

**1. Icons.** Get Lucide's SVG files. Don't type any path data from memory. Run this, which writes nothing in the repo:

```
cd <scratchpad> && npm pack lucide-static@latest < /dev/null && tar xzf lucide-static-*.tgz
```

Then copy the *inner elements* of `package/icons/<name>.svg` into `src/main/components/icons/lucide.tsx`:
- Use the export `lucide: Readonly<Record<LucideName, JSX.Element>>`, where each value is a fragment of `<path>`, `<rect>` and `<circle>` elements.
- `LucideName` is `"monitor" | "smartphone" | "globe" | "graduation-cap" | "settings" | "scroll-text" | "download" | "chevron-left" | "check" | "send" | "copy" | "share-2" | "message-square" | "volume-2" | "volume-x"`.
- Export `LucideIcon({ name, label? })`. It renders `LineIcon` (the existing 24-unit grid) with `data-icon={name}` and these presentation attributes: `fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"`. Apply them on this `<svg>` only, unless `.line-icon` already sets them.
- Put a header comment naming Lucide, the ISC licence and the package version.

**2. Pointer kind.** `usePointerKind(): "touch" | "mouse"` uses `useSyncExternalStore` over `matchMedia("(pointer: coarse)")` (subscribe to `change`). Its server snapshot is `"mouse"`.

**3. Click.**
- `state/audioSlice.ts`: `export const buttonClicked = createAction("audio/buttonClicked")`.
- `audio/sounds.ts`:
  - Add `CueId "click"` and `EffectFile "click-a"`.
  - Add `click: { cooldownMs: 80, file: "click-a", gainDb: -14, group: "tick", holdMs: 120, rank: 1 }`.
- `audio/director.ts` `heard`: the cues are `buttonClicked.match(action) ? ["click"] : previewSound.match(action) ? ["order"] : cuesFor(...)`.
- `components/MenuButton.tsx`:
  - Signature: `MenuButton({ icon, label, onPress, tone = "secondary", busy })`.
  - Renders a `<button type="button">` with `<LucideIcon name={icon} />` and `<span>{label}</span>`.
  - `className` is `"menu-button"` with tone `main` and `"menu-button secondary-button"` otherwise.
  - Sets `aria-busy={busy}`.
  - On click it dispatches `buttonClicked()`, then calls `onPress`.
- Also export `useClick(): () => void`, which returns a dispatcher of `buttonClicked()`. `BackButton` and the lobby's buttons call it (and Setup's Start, wired by `lobby-screen`).

**4. Click file.**
- Download Kenney's "Interface Sounds" (CC0) from https://kenney.nl/assets/interface-sounds into the scratchpad. Use the `click_002.ogg` take; check the name after unzipping, and if it differs, use the first `click_00N.ogg` and name it in the report. If the download fails, stop this step and report it. The rest of the card does not depend on it.
- Add `["click-a", <seconds rounded to 0.01>]` to the `takes` table in `scripts/audio/build-effects.ts` for future rebuilds. Do **not** run that script: it re-encodes every effect.
- Encode the one file with the script's `level()` settings for a short sound:
  1. Measure: `ffmpeg -hide_banner -i click_002.ogg -af loudnorm=print_format=json -f null - < /dev/null`, and read `input_tp`.
  2. Compute `gain = min(-6 - input_tp, -2 - input_tp)`.
  3. Encode: `ffmpeg -hide_banner -y -i click_002.ogg -af "volume=<gain>dB,afade=t=in:d=0.006,afade=t=out:st=<len-fade>:d=<fade>" -ac 1 -ar 44100 -map_metadata -1 -fflags +bitexact -c:a libmp3lame -b:a 64k -id3v2_version 0 -write_xing 1 assets/audio/effects/click-a.mp3 < /dev/null`, where `fade = min(0.06, len/4)`.
- Add a row to `assets/audio/ATTRIBUTION.md`: `click-a` | Interface Sounds, `click_002` | Kenney | CC0.

**5. Menu music.**
- `audio/files.ts`: `export const menuTrackId = "a-dragons-lullaby"`, and `menuTracks(support)`, which returns `musicTracks(support)` filtered to that id.
- `audio/director.ts`:
  - Add `export type MusicMode = "off" | "menu" | "game"`.
  - Replace `musicWanted` with `musicMode(state, hidden)`. It is `"off"` when hidden or when the music gain is 0, `"game"` when `isInGame(state.session)`, and `"menu"` otherwise. The otherwise case covers phase `idle` (Start, Settings, Credits, online screens and the lobby) and `setup`.
  - `SoundOutput.setMusic` becomes `(mode: MusicMode, gain: number) => void`.
  - The "music is on" notice keeps firing when the mode becomes `"game"` from anything else (unchanged for players).
- `audio/webAudio.ts`:
  - Build two players: `menu` (tracks `menuTracks(support)`, roll 0) and `game` (as today).
  - `setMusic(mode, gain)` calls `menu.set(mode === "menu", gain)` and `game.set(mode === "game", gain)`.
  - `duckMusic` ducks both. `unlock` calls `retry()` on both.
- A single-track playlist loops through the existing two-deck join (`nextTrack(0, 1) === 0`). Don't change `musicPlayer.ts` unless a test shows the loop fails. If it does, the fix is to cue the spare deck even when `spare.track === index` but it is the current deck.

**6. Start screen.**

Layout: one `<main className="screen card-screen start-screen">`.
- A speaker `<button className="menu-sound">` in the top-right corner of the card:
  - Shows `volume-2` when music is not muted, `volume-x` when it is.
  - Its `aria-label` is "Mute music" or "Unmute music".
  - It dispatches `setMuted({ channel: "music", muted: !muted })`.
- The kicker, then the `<h1>` (the app's name).
- One column of buttons, in this order:

| Button | Icon | Tone | What it does |
|---|---|---|---|
| **Local** | `smartphone` when `usePointerKind()` is `"touch"`, `monitor` otherwise | main (red) | Today's Create game: `game.start(() => dispatch(openSetup()))`. |
| **Online** | `globe` | secondary | Rendered by `PlayOnline` only when online is configured and ready (as today). |
| **Tutorial** | `graduation-cap` | secondary | `game.start(() => { dispatch(tutorialWanted()); dispatch(openSetup()); dispatch(chooseScenario(tutorialScenarioId as ScenarioId)); dispatch(startGame()); })`. Always shown. |
| **Settings** | `settings` | secondary | Navigate to `paths.settings`. |
| **Credits** | `scroll-text` | secondary | Navigate to `paths.credits`. |
| **Install** | `download` | secondary | `InstallButton variant="start"`, where the browser offers it. |

- Remove the `remembered()` "Show me how" logic from the Start screen.
- Delete the `home.start.create` and `home.start.copy` keys. Keep `home.start.guide`: the in-game Menu row still uses it. Keep `home.start.online`: Gate's heading uses it.
- `InstallButton variant="start"` renders `LucideIcon download` and `t("pwa.installShort")` and goes through `useClick`. Add `"pwa.installShort": "Install"`.

CSS (M1):
- `.start-screen { text-align: center; }`
- `.start-screen .screen-actions { margin-inline: auto; width: min(100%, 22rem); }`
- `.menu-button { display: flex; align-items: center; justify-content: center; gap: 10px; }`, with the icon at `22px`.
- `.menu-sound { position: absolute; top: var(--space-2); right: var(--space-2); }`. Use wave 2's spacing tokens, and set `position: relative` on the card.
- The landscape centring bug: the column's `max-width: 30rem` sits left-aligned inside the 46rem card. The fix is the `margin-inline: auto` above. Write the Playwright check first (`e2e/menu.spec.ts`, below) and see it fail.

**7. Settings screen.**
- Wave 2's `BackButton` sits at the very top, above the kicker. It goes to `routeForSession(session)`.
- The `<h1>` holds `<LucideIcon name="settings" />` followed by "Settings".
- Remove the Credits button, the bottom Back button and `ScenarioSources`.

**8. Credits screen.**
- `BackButton` sits at the top and always goes to `routeForSession(session)`. Drop the `state: paths.settings` logic: Settings no longer links here.
- The `<h1>` holds `<LucideIcon name="scroll-text" />` followed by "Credits".
- Then five closed `<details className="credit-section">`. Each `<summary>` holds an `<h2>` title and a `<small>` summary:

| Key | Title | Summary (`<small>`) | Body |
|---|---|---|---|
| `home.credits.music` | Music | Scott Buckley, CC BY 4.0 | The Music section of `audio/credits.ts` |
| `home.credits.effects` | Sound effects | Freesound, Wikimedia Commons and Kenney, CC0 and CC BY | The Sound effects section of `audio/credits.ts` |
| `home.credits.maps` | Maps | Sources and licences for each map | One `<h3>` per map, named by the first scenario that uses it and de-duplicated by map id (the ScenarioSources logic moves here), loaded lazily with `gated(...)` as today |
| `home.credits.icons` | Icons | Lucide, ISC licence | The line "Icons from Lucide (lucide.dev), ISC licence. Copyright (c) for portions of Lucide are held by Cole Bemis 2013-2022 as part of Feather (MIT). All other copyright (c) for Lucide are held by Lucide Contributors 2022.", followed by "The game uses the fonts already on your device." |
| `home.credits.software` | Software | Open-source libraries the game is built with | The generated list (step 9) |

- `audio/credits.ts` keeps its attribution lines as data (proper names, titles and licence statements are not translated). Its `title` field becomes `key: "music" | "effects"`. Its "Software" section (React Flow) is deleted: the generated list includes React Flow.
- The Software body is fetched when its `<details>` first opens, from `` `${import.meta.env.BASE_URL}software-licences.json` ``. While it loads, the body shows "Loading the list". If the fetch fails, it shows "The list could not be loaded. Try again when you are online." Each entry is a nested `<details>`: the summary reads `{name} {version}, {licence}` and the body is a `<pre className="licence-text">` holding the text.
- The `home.credits.kicker` key stays as "With thanks". Delete the `home.settingsScreen.sources`, `mapSources` and `source` keys once nothing uses them. The maps list reads "Source" via a new key, `"home.credits.source": "Source"`.

**9. Licence plugin (C1).** `scripts/licences.ts` exports:

```ts
export interface ShippedLicence { readonly name: string; readonly version: string; readonly licence: string; readonly author?: string; readonly text?: string }
export function packageRootOf(moduleId: string): string | undefined   // ".../node_modules/@scope/pkg/x.js" -> ".../node_modules/@scope/pkg"
export function collectLicences(roots: Iterable<string>, read: (path: string) => string | undefined): readonly ShippedLicence[]
export function licencePlugin(): Plugin
```

- `collectLicences` reads each root's `package.json` and takes `name`, `version`, and `license` (or `"UNKNOWN"`). It takes `author` as a string, or `author.name`. It takes the first file in the root matching `/^(licen[cs]e|copying)(\.(md|txt))?$/i` as `text`.
  - It de-duplicates by `name@version` and sorts by name.
  - It skips the game's own package (`spanish-diplomacy`).
- `generateBundle(_, bundle)` takes every chunk's `moduleIds` (log a warning and fall back to `this.getModuleIds()` if rolldown leaves `moduleIds` empty), maps them through `packageRootOf`, and emits `{ type: "asset", fileName: "software-licences.json", source: JSON.stringify(list) }`.
- `configureServer` (dev and e2e) serves `GET /software-licences.json` from `collectLicences` over `node_modules/<name>` for each entry in `package.json` `dependencies`.
- In `vite.config.ts`, register it **before** `pwaPlugin()`, so the service worker warms the file.
- Tests in `src/test/scripts/licences.test.ts`:
  - `packageRootOf` handles scoped, plain and non-node_modules ids.
  - `collectLicences` de-duplicates, sorts, finds `LICENSE.md` and `LICENCE` case-insensitively, and reports `UNKNOWN`.

### Strings (home catalog unless noted)

| Key | English |
|---|---|
| `home.menu.local` | Local |
| `home.menu.online` | Online |
| `home.menu.tutorial` | Tutorial |
| `home.menu.muteMusic` | Mute music |
| `home.menu.unmuteMusic` | Unmute music |
| `home.credits.<section>` and `<section>Summary` | The titles and summaries in the step 8 table (sections `music`, `effects`, `maps`, `icons`, `software`) |
| `home.credits.iconsBody`, `home.credits.fonts` | The two lines of the Icons body in step 8 |
| `home.credits.softwareLoading` | Loading the list |
| `home.credits.softwareFailed` | The list could not be loaded. Try again when you are online. |
| `home.credits.source` | Source |
| `pwa.installShort` (pwa catalog) | Install |

The summary lines contain "and". That is allowed: they are not headings or buttons.

### Tests

**Unit tests:**
- `src/test/audio/decisions.test.ts`:
  - "plays the menu music outside a game and the game's music in one": `idle` and `setup` give `setMusic("menu", g)`, `planning` gives `"game"`, a hidden tab gives `"off"`, and music muted gives `"off"`.
  - "a button click sounds at the Effects level": `buttonClicked` calls `play` with cue `click`. With effects muted, nothing plays.
  - "the music notice still comes with the game's music, not the menu's".
- `src/test/audio/player.test.ts`: "a one-track playlist starts again after its end", with fake timers.
- `files`: `menuTracks` returns exactly one track, `a-dragons-lullaby`.
- `src/test/ui/menu.test.tsx` (new):
  - The Start screen shows Local, Tutorial, Settings and Credits (Online when configured).
  - Local's icon is `smartphone` under a coarse pointer and `monitor` under a fine one: stub `matchMedia`.
  - Tutorial dispatches `tutorialWanted`, then `chooseScenario(tutorialScenarioId)`.
  - Pressing any menu button dispatches `buttonClicked` first.
  - The speaker toggles music mute.
- `src/test/ui/creditsSettings.test.tsx` (new):
  - Settings has Back first, the gear icon, and no Credits button.
  - Credits has five closed sections with the exact titles.
  - Opening Software fetches `software-licences.json` (mocked) and lists `react`. A failed fetch shows the failure line.
- Update every unit test that pinned "Create game", "Show me how" or "Play online". Assert through `t(key)`.

**`e2e/menu.spec.ts`** (Playwright, this card only, one run, own `E2E_PORT`):
- "the menu is one centred column": at 1440×800, 844×390 and 390×844, the centre of the Local button and the centre of the `<h1>` are each within 2 px of `viewport.width / 2`. Write this first and watch it fail.
- "every menu button is at least 56 px tall on touch": with `test.use({ hasTouch: true, isMobile: true, viewport })` at 390×844 and at 320×640 (the CI e2e run uses only the `chromium` project), and check that the Credits button is in view without scrolling at 390×844.
- "Credits opens closed, and Software lists React".
- "Settings has Back at the top and no Credits".

**`e2e/sound.spec.ts`**, test 1:
- Drop the Credits leg (Credits is no longer reachable from Settings).
- Replace `expect(music).toEqual([])` with: every requested music URL contains `a-dragons-lullaby` (the menu track), and none of the other three track ids appears.

**Acceptance:**
- All the gates pass (lint, typecheck, unit tests with coverage at 93%, build).
- `npm run budgets:check` passes.
- `npm run e2e:density` is unchanged (nothing on the place card changes).
- `build/dist/software-licences.json` exists and lists `react`, `@reduxjs/toolkit`, `zod`, `three` and `@xyflow/react`.

---

## Card `lobby-server` (Sonnet)

**Owns:**
- `src/main/game/online.ts`, `game/types.ts` (`GameRecord.ready`), `game/api.ts`, `game/client.ts` (`OnlineApi`, refusal codes).
- `src/server/http/` (`lobby.ts`, `chat.ts`, `read.ts`, `view.ts`, `handlers.ts`, `types.ts`).
- `src/main/remote/` (`lobby.ts`, `wire.ts`, `words.ts`), `i18n/en/remote.ts`
- `integration/`
- `infra/test/game-api-stack.test.ts`, only if a hard-coded list there names every action.
- Their unit tests under `src/test/game/`, `src/test/server/` and `src/test/remote/`.

**Don't touch:** the screens, the scenario packages, `infra/lib/` (the gateway route list derives from `actionNames`).

### Shapes

```ts
// game/types.ts, GameRecord
/** Lobby sides whose person pressed Ready. Cleared for a person on any change of their seats. Absent: none. */
readonly ready?: readonly FactionId[];

// game/api.ts, apiRequests
ReadySeat: z.object({ ...game, ready: z.boolean() }),
AssociateSeat: z.object({ ...seat, inviteCode: inviteCode.optional(), move: z.literal(true).optional() }),

// game/client.ts
export interface OnlineSeat { /* existing */ readonly ready: boolean; /** The host holds it. */ readonly host: boolean }
export interface LobbyMessage { readonly author: FactionId; readonly id: string; readonly mine: boolean; readonly text: string }
// OnlineApi gains:
readonly setReady: (gameId: GameId, ready: boolean) => Promise<OnlineResult<OnlineGame>>;
readonly takeSeat: (gameId: GameId, factionId: FactionId, inviteCode?: string, options?: { readonly move?: true }) => Promise<OnlineResult<OnlineGame>>;
readonly lobbyChat: (gameId: GameId, factionId: FactionId) => Promise<OnlineResult<readonly LobbyMessage[]>>;
readonly sayInLobby: (gameId: GameId, factionId: FactionId, turnNumber: number, text: string) => Promise<OnlineResult<readonly LobbyMessage[]>>;
// onlineRefusalCodes and OnlineRefusalCode (game/online.ts) gain "not-ready".
```

### Build steps

1. **The rules in `game/online.ts`:**
   - `setReady(scenario, record, actor, ready: boolean): OnlineResult`:
     - Run `lobbyProblem`-style checks: `game-ended` or `not-lobby`.
     - `mine` = the factions whose seat is `{ kind: "human", playerId: actor.playerId }`. If there are none, refuse with `not-your-seat`.
     - `next` = `ready ? union(record.ready, mine) : record.ready minus mine`, sorted in scenario faction order.
     - If it is unchanged, return `accepted(record)`. Otherwise return `bump(record, { ready: next })`.
   - `takeSeat(..., factionId, options: { readonly move?: boolean } = {})`:
     - On success, remove every faction the actor held before, and `factionId`, from `ready`.
     - With `move`, the actor's other seats become `{ kind: "computer" }` in the same bump.
     - A repeat (they already hold it, and with `move` hold nothing else) is `accepted(record)`.
   - `leaveSeat`: remove `factionId` from `ready`.
   - `startGame`, lobby branch, before `createGame`: if any human seat whose `playerId !== actor.playerId` is missing from `ready`, refuse with `not-ready`. Then carry the lobby talk across: when `record.state.chat` is defined, the started record's `state.chat` is `omit(record.state.chat, "acts")` (the `omit` helper in `engine/objects`). The started record has no `ready`.
   - `sayInLobby(scenario, record, actor, say: { factionId; text }): CommandResult` (no `to`, so no computer answers a lobby line):
     - `record.phase !== "lobby"` gives `not-lobby`.
     - The seat must be held by the actor; otherwise `not-your-seat`.
     - Otherwise return `applyChat(scenario, record, { kind: "chat-say", channel: tableId, factionId, text, turnNumber: record.state.turnNumber })` (`game/chat.ts`, `engine/chat/state.ts`).
     - Check that the result type lines up with `CommandResult`.
2. **The server (`src/server/http/`):**
   - `types.ts`: add `"ReadySeat"` to `actionNames` after `"DisassociateSeat"`, and `ReadySeat: "game"` to `actionGroups`.
   - `lobby.ts`: `readySeat(deps, caller, body)` is `mutate(deps, caller, body, (found) => decided(found, online.setReady(found.scenario, found.record, found.actor, body.ready), gameReply(deps, found)))`. `associateSeat` passes `{ move: body.move === true }`.
   - `handlers.ts`: add `ReadySeat: readySeat` to `routes`.
   - `chat.ts`:
     - Change `decide(deps, found, command, request)` to take a 5th parameter, `run: () => CommandResult`. Today's call passes `() => applyCommand(...)`.
     - In `talkAction`, before `notPlaying`:

       ```
       if (record.phase === "lobby") {
         if (!parsed.ok || parsed.command.kind !== "chat-say" || parsed.command.channel !== tableId) return refuse("not-started");
         return decide(deps, found, parsed.command, request, () => online.sayInLobby(found.scenario, record, found.actor, { factionId, text: parsed.command.text }));
       }
       ```

       Move the `parseCommand` call up as needed. An `OnlineRefusal` from `sayInLobby` maps to `refuse(code)`.
   - `read.ts` `getGame`:
     - Talk is read for the seat in the lobby too: `chat` uses `seen` whenever it is defined.
     - `diplomacy` and `chatReports` stay limited to `record.phase === undefined`.
     - Update the comment.
   - `view.ts` `gameShape`: each seat row gains `ready: true` when its faction is in `record.ready`, and `host: true` when its human holder is `meta.hostId`. Omit both otherwise.
3. **The remote client (`src/main/remote/`):**
   - `wire.ts`: the seat schema gains `ready: z.literal(true).optional()` and `host: z.literal(true).optional()`. `toOnlineGame` maps them to booleans.
   - `lobby.ts`:
     - Add `"ReadySeat"` to `SeatAction`.
     - `setReady` calls `seatAction("ReadySeat", { gameId, ready })`.
     - `takeSeat` passes `move: true` when asked.
     - `lobbyChat` calls `transport.call("GetGame", { gameId, factionId })` and maps the table channel's messages of kind `say` to `LobbyMessage` (`mine` when `author === factionId`). A missing chat gives `[]`.
     - `sayInLobby` calls `transport.call("ChatSay", { gameId, factionId, turnNumber, channel: "table", text, requestId })`, with a request id made as `talk.ts` makes one, then maps `value.chat` the same way.
   - `words.ts`: `case "not-ready": return t("remote.notReady")`.
4. **Strings:** `remote.notReady`: "Everyone must be ready before the game starts."
5. **Existing tests broken by the ready gate.**
   - First add helpers:
     - `integration/support/game.ts startTable`: every guest seat calls `readySeat({ gameId, ready: true })` before the host's StartGame. Add a `readySeat` method to `driver.ts`'s `Player`.
     - `src/test/server/http/harness.ts` and `treatyKit.ts`: an equivalent `readyGuests(...)` before StartGame.
   - Then run `npx vitest run src/test/server src/test/remote src/test/game` and fix each `not-ready` failure by calling the helper. The likely files are `actions`, `edges`, `guarantees`, `chat`, `entries`, `devServer` and the `socket` tests, and `remote/recheck` and `review`.
   - Don't change what those tests assert.

### Tests

**Unit tests, `src/test/game/online.test.ts`:**
- "Ready marks every side its person holds, and a repeat changes nothing"
- "Ready is refused to a person with no side, and outside a lobby"
- "taking a side clears that person's Ready"
- "move frees the other side in the same step"
- "leaving a side drops it from Ready"
- "Start is refused while another person is not ready"
- "the host need not press Ready"
- "a lobby with only the host starts at once"
- "Start carries the table talk into the game, without its counts"
- "a person may say something to the table in the lobby"
- "nobody without a side may talk in the lobby"

**Server, `src/test/server/http/actions.test.ts` and `chat.test.ts`:**
- "ReadySeat answers the game with the seat ready"
- "StartGame says not-ready"
- "ChatSay to the table works in a lobby and pushes to the seat holders"
- "a group, an ask or a mute in a lobby is not-started"
- "GetGame in a lobby carries the caller's talk and no diplomacy"
- "the action list and the contract still agree"

**Remote, `src/test/remote/client.test.ts`:** the request shapes of `setReady`, `takeSeat` with `move`, `lobbyChat` and `sayInLobby`, and `not-ready` worded.

**API, new `integration/suites/lobby.api.ts`** (in-memory target by default):
1. "Start waits for every guest's Ready": host plus one guest; StartGame gives `not-ready`; the guest ReadySeat; StartGame is ok and the game is `PLAYING`.
2. "switching side clears Ready": the guest is ready, then AssociateSeat with `move: true` to the other open side. The old seat is open, `ready` is false, and the new seat is not ready.
3. "lobby chat carries into the game": the guest ChatSay on the table in the lobby; the host's GetGame (as its faction) shows the message; a ChatOpenGroup gives `not-started`; after Start, the guest's GetGame table channel still holds the message.

**Acceptance:**
- `npm run test:api` and `(cd infra && npm run typecheck && npm test)` pass.
- `spec:check` is untouched.
- `ReadySeat` appears in `actionNames` and in the gateway routes test.

---

## Card `lobby-screen` (Sonnet), after `menu` and `lobby-server`

**Owns:**
- The Lobby and Join screens, `joinLink.ts`, `OnlineLinks.tsx`
- A new `presentation/screens/lobby.ts` (pure view model).
- The `online` and `onlineMore` catalogs, `_online.scss`
- `src/test/ui/online/`
- `e2e/online.spec.ts` (its lobby part) and `e2e/onlineHarness.ts`
- The Setup screen's Start button: add `useClick()` to it (M5). One line.

**Don't touch:** `game/`, `server/`, `remote/` (call only the `OnlineApi` that `lobby-server` added), and `components/icons/lucide.tsx` (use it).

### View model (`presentation/screens/lobby.ts`, pure, unit-tested)

```ts
export type SeatStatus = "you" | "host" | "ready" | "not-ready" | "open";
export interface LobbyRow { readonly factionId: FactionId; readonly status: SeatStatus; readonly who: "you" | "player" | "open"; readonly take: boolean; readonly leave: boolean }
export function lobbyRows(game: OnlineGame, factions: readonly FactionId[]): readonly LobbyRow[]
export function startState(game: OnlineGame): { readonly enabled: boolean; readonly waiting: number }  // waiting = human seats not mine-as-host, not host, not ready
export function unreadCount(messages: readonly LobbyMessage[], seenId: string | undefined): number   // messages after seenId that are not mine; ids compare as numbers
```

Row rules:
- `take` is true on `OPEN` rows when the caller holds zero or one side (one means a switch with `move`).
- `leave` is true on the caller's row.
- `status` is `"host"` for the host's seat, `"ready"` or `"not-ready"` for other people, and `"open"` for open sides. The caller's own non-host row shows `"ready"` or `"not-ready"`.

### Build steps

1. **Lobby layout, top to bottom:**
   - `BackButton`, which goes to the games list.
   - The `<h1>` with the scenario's name, then the turn-time line.
   - The invite block (code, Copy code, Share or Copy link), as today, with Lucide `copy` and `share-2` icons.
   - A `role="tablist"` with two tabs, **Sides** and **Chat**. Chat carries a badge of `unreadCount`, with the aria-label "Chat, {count} unread" when the count is above 0. The selected tab is kept in component state, starting on Sides.
   - The tab panel.
   - The sticky bar (`setup-bar online-bar`, never scrolls), described in step 4.

   Use one layout at every width (D17).
2. **The Sides panel:**
   - One row per faction: flag, name, who ("You", "Another player", "Open, a computer plays it"), and a status chip. The chip is "Host", "Ready" with a `check` icon, or "Not ready". Open rows have none.
   - Take: `takeSeat(gameId, id, undefined, iHold ? { move: true } : undefined)`. Leave: as today.
   - Keep the note lines: the host note and the guest note.
   - The host's Delete game confirmation stays at the bottom of this panel.
3. **The Chat panel:**
   - If the caller holds no side, it shows only "Take a side to join the chat."
   - Otherwise it shows the message list (`<ol aria-live="polite">`). Each line is `<b>{author side's name, or "You" when mine}</b> {text}`. With no messages it shows "No messages yet. Say hello to the table."
   - Then a form: a text input with the placeholder "Message the table" and `maxLength = submissionLimits.text`, and a **Send** button with the `send` icon.
   - On mount, and whenever `game.version` changes, call `lobbyChat(gameId, mySide)`.
   - Send calls `sayInLobby(...)`, replaces the list with the answer, and clears the input. Disable Send while the text is empty or a send is in flight.
   - Refusals show inline under the form through the existing `Progress` and `useRemoteAction`.
   - Unread: while the Chat tab is selected, `seenId` is the newest message id.
4. **The bar:**
   - Back is gone: it moved to the top.
   - For a guest holding a side: a **Ready** toggle (`aria-pressed`). Pressed shows the `check` icon and the label "Ready". The hint beside it reads "Press Ready when you have your side." while unpressed and "Waiting for the host to start." while pressed. It calls `setReady(gameId, !ready)`.
   - For the host: a **Start** button. It is disabled until `startState(game).enabled`. The hint is "Waiting for {count} more to be ready." or "Everyone is ready."
   - Every bar and tab button calls `useClick()`.
5. **Join.** When `find` answers a game with `status === "LOBBY"`:
   - If the caller already holds a side, `navigate` to its lobby (replace).
   - Otherwise, if there is an `OPEN` side, `takeSeat` the first open one in scenario order, record `game-joined`, and navigate to the lobby.
   - Otherwise show the existing sides list with the line "Every side is taken. Ask the host to free one."

   Games already under way keep today's request flow. This applies to a link and to a typed code alike. Remove the side-picking UI for lobbies.
6. **The deep link while signed out:** the code is already kept across sign-in (`keepJoinCode` and `takeJoinCode` in `OnlineLinks`). Confirm that after sign-in the router lands on `join/:code`, which then (step 5) lands in the lobby. Fix only if the test shows otherwise.

### Strings (online catalog)

| Key | English |
|---|---|
| `online.lobby.tabSides` | Sides |
| `online.lobby.tabChat` | Chat |
| `online.lobby.unread` | Chat, {count} unread |
| `online.lobby.hostSeat` | Host |
| `online.lobby.ready` | Ready |
| `online.lobby.notReady` | Not ready |
| `online.lobby.readyHint` | Press Ready when you have your side. |
| `online.lobby.readyWait` | Waiting for the host to start. |
| `online.lobby.readying` | Telling the table you're ready |
| `online.lobby.start` | Start (was "Start game") |
| `online.lobby.waitingFor` | Waiting for {count} more to be ready. |
| `online.lobby.allReady` | Everyone is ready. |
| `online.lobby.chatNoSide` | Take a side to join the chat. |
| `online.lobby.chatEmpty` | No messages yet. Say hello to the table. |
| `online.lobby.chatPlaceholder` | Message the table |
| `online.lobby.chatSend` | Send |
| `online.lobby.chatSending` | Sending |
| `online.join.allTaken` | Every side is taken. Ask the host to free one. |

Delete the keys that nothing reads any more, such as the old Back in the bar if it is unused.

### Tests

**Unit, `presentation/screens/lobby`:**
- "rows say Host, Ready, Not ready and open"
- "Take is offered to a person with one side, as a switch"
- "Start waits for every guest and counts them"
- "unread counts only others' messages after the last seen"

**UI, `src/test/ui/online/online.test.tsx`:**
- "the host sees Start disabled until the guest is ready"
- "a guest presses Ready and sees it pressed"
- "chat shows the table's lines, sends one, and counts unread on the Chat tab"
- "a person with no side is asked to take one before chatting"
- "a shared link, opened signed out, takes a side and lands in the lobby after sign-in": render at `?join=ABCD2345` signed out, sign in with the dev name, and expect the Lobby heading and the "You" row.
- "a typed code joins the first open side". Update the existing join tests that picked a side.

**e2e, `e2e/online.spec.ts`** (`--project=online`, one run):
- After Bob joins (now straight into the lobby), Bob sends "Hello" on the Chat tab and Alice's Chat tab shows "Hello" and an unread badge.
- Alice's Start is disabled. Bob presses Ready. Alice presses Start.
- The rest of the spec is unchanged.

**Acceptance:**
- The gates pass.
- The online e2e project passes once.
- At 390×844 the bar (Ready or Start) is in view with three sides listed, without scrolling. Assert this in the e2e spec with `toBeInViewport()`.

---

## Card `tutorial-scenario` (Sonnet)

**Owns:**
- `src/scenarios/spanish-civil-war-1936-tutorial/scenario.json` (new).
- `src/main/scenarios/schema/` (`listed`, `when: "always"`, `stance`), `src/main/engine/types/scenario.ts` and `systems.ts`.
- `src/main/engine/d20/modifiers.ts`
- `src/main/ai/computerPlayer.ts` and a new `src/main/ai/stance.ts`.
- `src/main/scenarios/registry.ts` (`listed` on the summary).
- The Setup and New game scenario pickers, and `state/gameSlice.ts` (the default scenario), so that unlisted scenarios are left out.
- `scripts/build-server-scenarios.ts`
- `src/scenarios/scenario.schema.json` (generated).
- `project/specs/scenario-package.md` (document the three fields).
- Their tests.

**Don't touch:**
- `src/main/tutorial/` (the guide card's).
- Spain's own `scenario.json`
- `e2e/`

### Build steps

1. **Schema and types:**
   - The top-level scenario gains `listed: z.boolean().optional()` (absent means listed; optional so the TypeScript-built fixtures still compile), described as "Shown in the game setup and online pickers, and served online. A tutorial package is false."
   - `factionModifierSchema.when` becomes `z.enum(["holds-controlled-city", "always"])`, described as "always: in every battle the faction fights." `ModifierCondition` gains `"always"`.
   - `aiProfileSchema` gains `stance: z.enum(["fight", "hold"]).optional()` (absent means fight), described as "hold: never attacks. Its units move only within ground it controls; it flies no raids, and Air Support only over ground it controls." `AiProfile` gains `readonly stance?: "fight" | "hold"`.
   - `aiOverridesSchema` gains `stance` as optional.
   - Run `npm run spec:build`, then `spec:check`.
2. **`d20/modifiers.ts`:** add `const applies = (m) => m.when === "always" || holdsCity(scenario, state, m.factionId, territoryId)`, and use it in the attack filter and in the defence loop in place of the two `holdsCity` calls.
3. **`ai/stance.ts`:** `export function holdOnly(scenario, state, factionId, orders: readonly Order[]): readonly Order[]` keeps:
   - every order that is not a `move` or an `air-mission`;
   - a `move` whose `to` and every `legs[].to` are `controlled` by `factionId` in `state.control`;
   - an `air-mission` of kind `patrol` or `recon`;
   - a `support` mission over a territory `controlled` by `factionId`.

   It drops `raid`.

   In `generateComputerSubmission`, after the planners run, apply `holdOnly` when the faction's profile `stance === "hold"`. Use the same profile lookup the planners use: grep `ai.profiles`. Seat personas merge over it, so a persona can't undo it unless it sets `stance`.
4. **Registry and pickers:**
   - `ScenarioSummary` gains `readonly listed: boolean`.
   - The Setup and New game pickers and the `gameSlice` default use `registry.list().filter((s) => s.listed)`. `ScenarioSummary.listed` is `scenario.listed !== false`.
   - `chooseScenario` with an unlisted id still works: the tutorial starts that way.
   - `scripts/build-server-scenarios.ts` skips a folder whose `scenario.json` has `"listed": false`. Run `npm run server:scenarios`: the output must be unchanged.
5. **The package.** Copy Spain's `scenario.json` to `src/scenarios/spanish-civil-war-1936-tutorial/scenario.json` and make these edits, all JSON:

| Path | Value |
|---|---|
| `id` | `"spanish-civil-war-1936-tutorial"` |
| `name` | `"Tutorial: Spain, July 1936"` |
| `listed` | `false` |
| `map` | `"../spanish-civil-war-1936/map.json"`. If the registry test in step 6 fails to resolve it, copy `map.json` and `sub-territory-topology.json` in and use `"./map.json"`. |
| `victory.goals.republic.requires` | `[{"@type":"holds-city","@data":{"cityId":"seville"}},{"@type":"holds-city","@data":{"cityId":"cordoba"}}]`, with `ends: true` |
| `d20.factionModifiers` | `[{"id":"tutorial-edge","name":"Tutorial edge","factionId":"republic","when":"always","attack":3,"defence":3}]` |
| `ai.profiles.north.stance`, `ai.profiles.south.stance` | `"hold"` |
| `territories[andalucia].initialControl.@data.attackerFactionId` | `"republic"` |
| `units`: remove the North's | every North unit in ground it shares with the Republic: `north-simancas-40`, `north-milan-32`, `north-oviedo-guards` (Asturias), `north-aragon-17`, `north-gerona-18` (Aragón), `north-argel-27` (Extremadura), `north-flandes-5` (País Vasco). 12 ground units become 5, all in the North's own ground (Castilla y León, Galicia and Navarra), next to Madrid. This is slightly under half, and it is forced by D14. |
| `units`: remove the South's | `south-granada-6`, `south-lepanto-5`, `south-legion`, `south-regulares`, `south-palma-36` (9 ground units become 4) |
| `factions[republic].startingStock.manpower` | `4` (was 10), so the farms lesson meets a real shortage |
| `factions[republic].briefing.objective` | "Take Sevilla and Córdoba from the Army of Africa. The insurgents are weak this time, and they will only defend." |
| `factions[republic].briefing.firstTurnHint` | "Your regiment at Málaga is already fighting in Andalucía. Send more units to join it." |
| `factions[republic].objectiveTerritoryIds` | `["andalucia", "madrid"]` |

   - After removing a unit, grep its id across the file (generals' attachments, manifest, voices, notes) and remove or repoint each reference. The loader test in step 6 must pass.
   - If a contested territory is left with no North or South units, leave it as it is: the standing-battle rules settle it.
   - Ship nothing else (no plugin, no assets).
6. **Peace with the North must be acceptable.**
   - The test `northSignsPeace` (below) must pass. If it fails, apply these edits in order, rerunning after each and stopping at the first pass:
     1. Set `diplomacy.trust.start` Republic↔North to `60` both ways.
     2. Set `ai.diplomacy.factions.north.fears[republic].weight` to `1`.
     3. Remove `madrid` from `ai.diplomacy.factions.north.wants`.
     4. Set `ai.diplomacy.scorer.pactValue` to `3`.
   - If all four fail, stop and report the score and reasons that `adviseComputer` gave.

### Tests (new `src/test/scenarios/tutorial.test.ts`, on the real package via the built-in registry)

1. "the tutorial loads, shares Spain's map, and is not listed": `registry.require(id).map.id === "iberia-1936"`, it is absent from `list().filter(listed)`, and Spain is still listed first.
2. "the North and South open weakened, and the North shares no ground with the Republic": ground counts per faction (5 and 4), and no North unit in a territory where the Republic has a unit. Generals and aircraft are unchanged.
3. "the Republic rolls +3 attacking and defending anywhere": the battle modifiers (`modifiers.ts` entry point) for a Republic attack into a territory with no Republic city include `{ kind: "faction", roll: 3, role: "attack" }`, and a North attack on Madrid has `roll: -3` defence for the Republic.
4. "the goal is Sevilla and Córdoba": `goalHolds` is false at the start, and true on a state copy where `cityControl.seville` and `cityControl.cordoba` are `"republic"`. `evaluateVictory` then ends the game with the Republic as winner.
5. "the passive sides never attack" (L2): create a game of the tutorial with every seat on the computer (`game/service createGame`, then `applyCommand` `advance` for turns 1 to 5 with the seeded test entropy that other service tests use). On each turn:
   - The North's and South's saved orders pass `holdOnly` unchanged.
   - No battle outcome of the turn has `north` or `south` among its attackers.
6. "holdOnly drops raids and moves into ground the side does not control": unit tests on a small fixture (`src/test/support/modularFixture.ts`).
7. "the North signs a peace with the Republic" (`northSignsPeace`): `adviseComputer(tutorial, initialState, "north", { parties: ["republic","north"], clauses: [{ type: "non-aggression", ... }], lifetime: 6 }, "republic").verdict === "sign"`. Build the clause as `src/test/diplomacy/treaties.test.ts` does.
8. "the Republic's aircraft can fly Air Support over Andalucía on turn 1": `actionsFor` offers a support mission at `andalucia` to `rep-breguet-bombers`. If it does not, stop and report: do not move units to make it pass.
9. "signing the peace starts no crisis": put a signed non-aggression treaty between the Republic and the North on the opening state (as `src/test/diplomacy/treaties.test.ts` does), resolve one turn, and assert no crisis is open.
10. "the server is not given the tutorial": `scenarioFiles` (`src/server/turn/scenarioFiles.ts`) has no key `spanish-civil-war-1936-tutorial`.

**Acceptance:**
- The gates pass, and `spec:check` passes.
- The golden game is unchanged: Spain's data is untouched.
- The test for the generated server scenario list passes.
- Record playtest suspicions in the report, without investigating them:
  - Can the win be reached in about 5 turns?
  - Does the AI's own drafting send the Republic odd offers?

---

## Card `tutorial-guide` (Sonnet), after `tutorial-scenario`

**Owns:**
- `src/main/tutorial/` (all of it), `src/main/state/tutorialSlice.ts`, `src/main/i18n/en/tutorial.ts`
- The guide's observation, built in the planning screen and the results screen. Only the `observation` object and the `TutorialLoader` props change.
- `src/test/tutorial/`
- `e2e/tutorial.spec.ts` and `e2e/tutorialShots.spec.ts`

**Don't touch:** the Start screen (the menu's Tutorial button uses `tutorialScenarioId`), the engine and AI, and the scenario JSON.

### Model

```ts
// state/tutorialSlice.ts
export type LessonId = "first-orders" | "air-support" | "peace" | "march" | "farms" | "manifest" | "won";
export type StepId = "open" | "tick" | "attack" | "recruit" | "end" | "report"
  | "air-open" | "air-fly" | "peace-open" | "peace-offer" | "march-open" | "march-send"
  | "farms-open" | "farms-build" | "manifest-open" | "manifest-pick" | "won";
export interface TutorialRun {
  readonly gameId: string;
  readonly turn: number;                       // the turn being guided
  readonly lessons: readonly LessonId[];       // started this turn, in order, at most `lessonsPerTurn`
  readonly finished: readonly LessonId[];      // finished or passed, in this game
  readonly done: readonly StepId[];            // steps done this turn
  readonly ended?: "finished" | "skipped";
}

// tutorial/lessons.ts
export interface Lesson {
  readonly id: LessonId;
  /** Whether it starts now: judged on the board being planned (or the results), never on the screen alone. */
  readonly starts: (context: Context, observation: Observation) => boolean;
  readonly steps: readonly StepDefinition[];
}
export const lessonsPerTurn = 2;
export const lessons: readonly Lesson[];       // in the order below
```

- `Context` gains `goal: GoalPlaces`, from a new pure `goalPlaces(scenario, factionId)`. It returns `{ cities: CityId[]; territories: TerritoryId[] }`, read from the side's victory goal's `holds-city` (each city's `territoryId`) and `holds-territory` conditions. It names no scenario id.
- `Observation` gains:
  - `world?: "manifest" | "diplomacy" | "standing"` (when the World card is open, from wave 2's `ui` slice or the world-tab store);
  - `over?: { readonly won: boolean }` (the results screen on game-over: `won` when the viewer is among `result.victory` winners).
- `StepDefinition.show` may also return `target?: TerritoryId` and `close?: MessageKey`. The machine puts `values = { place, target }` (names), and `StepView` gains `close?: MessageKey`, which the Skip button uses as its label when present.

### The machine (`machine.ts` `read`), replacing today's walk

1. If `run.ended` is set, return.
2. If `observation.scene === "planning"` and `state.turnNumber !== run.turn`, start a new turn: `finished ∪= run.lessons`, then `run = { ...run, turn, lessons: [], done: [] }`.
3. Find the current lesson: the first in `run.lessons` with any step that applies and is not done. If there is none and `run.lessons.length < lessonsPerTurn`:
   - Take the first lesson in `lessons` order that is not in `finished`, not in `run.lessons`, and whose `starts` is true.
   - Append it, and make it current.
   - The `won` lesson ignores `lessonsPerTurn`.
4. Walk the current lesson's steps exactly as today's `read` walks `steps`: `applies`, then `done` (sticky through `run.done`), the first one left, and `show`. Results-scene steps show only in the results scene.
5. When every lesson in `lessons` except `won` is in `finished` (or the current one) and nothing is current, return without a step. The run stays open until `won` or Skip.
6. `won` finishes the run (`ended: "finished"`, remembered as today) when its step is done.

Keep `begin` and `skip`. `begin(gameId, turn)` returns `{ gameId, turn, lessons: [], finished: [], done: [] }`.

### Lessons (in order) and their lines

| Lesson | Starts when | Steps and pointers | Done when |
|---|---|---|---|
| `first-orders` | `turnNumber === 1`. Its `courseOf` call passes the goal territories as `focus` (below). | Today's `open`, `tick`, `attack`, `recruit`, `end`, `report`, unchanged | as today |
| `air-support` | `turnNumber >= 2` **and** the side will fight in a goal territory this turn: it has units in a contested goal territory, or its plan has a `move` into one. Also, one of its aircraft is offered a `support` mission there (`actionsFor`, `isMissionAction`). | `air-open`: ring the aircraft's territory ("Your attack needs air cover. Tap {place}."). `air-fly` once that place's card is open: element `air-support` ("Fly Air Support over {target}.") | the plan has an `air-mission` with `mission.kind === "support"` |
| `peace` | `turnNumber >= 3`, the side is at war with a rival whose units are next to the side's seat territory (`faction.seatTerritoryId`, `state.diplomacy.wars`), no treaty in force with that rival has a `non-aggression` clause, and no draft by the side names it | `peace-open`: element `world-diplomacy` ("{target} threatens {place}. Open Diplomacy.", with target the rival's name and place the seat). `peace-offer` when `world === "diplomacy"`: element `draft-send` ("Offer {target} Peace, then send it.") | a draft authored by the side, with that rival as a party and a `non-aggression` clause, is in `state.diplomacy.drafts`, or a treaty with one is in force |
| `march` | a treaty in force with a former rival has `non-aggression`, and the side has idle units in its seat territory (`course.waiting`) | `march-open`: ring the seat ("Peace holds. Tap {place}."). `march-send`: elements `tick` then `move` ("Send them toward {target}.", target the first goal territory) | the plan has a `move` from the seat territory |
| `farms` | `turnNumber >= 2` and the Manpower in `state.treasuries[side]` is below the highest Manpower cost among the unit types the side may recruit (3, a militia column, in the tutorial, read from data); **or** `turnNumber >= 4` | `farms-open`: ring the first own sub-territory's territory where `buildChoices` offers an available development whose type yields `manpower`. Use "Men are running short. Tap {place}." when short, otherwise "Farms bring more men each turn. Tap {place}.". `farms-build`: element `develop` ("Raise the farms here.") | the plan has a `build` with `project.kind === "development"` whose development's `resource` is `manpower` |
| `manifest` | `turnNumber >= 4`, a goal city is not held, and the side has a free Manifest slot (`slotCount` versus `entryOf(...)` in progress) and an item it can start now (`itemStatus` or `manifestRefusal` gives none) | `manifest-open`: element `world-manifest` ("{target} still holds out. Open the Manifest.", target the first unheld goal city). `manifest-pick` when `world === "manifest"`: element `manifest-start` ("Pick a card to work on.") | the plan has a `manifest` order |
| `won` | `observation.over?.won === true` | `won`: element `finish` ("You took both cities. You won the tutorial."), with `close: "tutorial.done"` | the player presses Done (Skip) |

Code reads data, never ids. Which development yields Manpower, which cities the goal names, and the seat are all read from the scenario.

`courseOf(scenario, state, factionId, focus?: readonly TerritoryId[])`:
- With `focus`, `attacksFrom` also keeps offers whose `relation` is `"join-battle"` when their target is a focus territory. The Republic already stands in contested Andalucía, so a move there is `join-battle`, not `attack` (`relationTo` in `engine/actions/routes.ts`).
- With `focus`, a stop whose `attacks` include a focus territory ranks first.
- The target is a focus territory when the stop attacks one.
- Without `focus`, nothing changes.

### Targets (`targets.ts`)

Add selectors for `air-support`, `world-diplomacy`, `draft-send`, `develop`, `world-manifest`, `manifest-start` and `finish`, written against the markup **after wave 2 merges**:
- Grep the place card's air and build sections, the top bar's World button and its tabs, the diplomacy draft's send control, the Manifest's start control, and the game-over screen's main button.
- Prefer `data-*` attributes and roles. For `world-diplomacy` and `world-manifest`, list the World card's tab selector **before** the World button: World reopens on its last tab, and the always-present button would otherwise match first. If a control has no stable hook, add a `data-tutorial="<name>"` attribute to it. This is the only screen markup this card may add.
- Extend `targets.test` (pieces) with one case per new name, rendering the real component.

### Strings (`tutorial` catalog; keep the existing keys)

| Key | English |
|---|---|
| `tutorial.air.open` | Your attack needs air cover. Tap {place}. |
| `tutorial.air.fly` | Fly Air Support over {target}. |
| `tutorial.peace.open` | {target} threatens {place}. Open Diplomacy. |
| `tutorial.peace.offer` | Offer {target} Peace, then send it. |
| `tutorial.march.open` | Peace holds. Tap {place}. |
| `tutorial.march.send` | Send them toward {target}. |
| `tutorial.farms.short` | Men are running short. Tap {place}. |
| `tutorial.farms.plain` | Farms bring more men each turn. Tap {place}. |
| `tutorial.farms.build` | Raise the farms here. |
| `tutorial.manifest.open` | {target} still holds out. Open the Manifest. |
| `tutorial.manifest.pick` | Pick a card to work on. |
| `tutorial.won` | You took both cities. You won the tutorial. |
| `tutorial.done` | Done |

### Other steps

- `eligibility.ts`: `tutorialScenarioId = "spanish-civil-war-1936-tutorial"`. `canGuide` is unchanged otherwise. The in-game Menu row ("Show me how") appears only in that game, and restarts the guide with `begin` on the current turn, keeping `finished`.
- `README.md`: rewrite it for lessons: what a lesson is, and how to add one (id, lines, `starts`, steps, targets, test).
- `e2e/tutorial.spec.ts`: start from the menu's **Tutorial** button. Check that turn 1's attack step names Andalucía. `tutorialShots.spec.ts`: the same entry. Run these two specs once.

### Tests (`src/test/tutorial/`)

**`lessons.test.ts`**, one test per lesson, using tutorial-package states built with the helpers of `machine.test.ts` (set `turnNumber`, `treasuries`, `control`, `diplomacy` on `initialGameState`):
- "`air-support` starts on turn 2 when the side fights in Andalucía and its bombers reach it"
- "… not on turn 1"
- "… not when no aircraft reaches"
- "`peace` starts on turn 3 while the North is at war next to Madrid"
- "… not with a draft already sent"
- "`march` starts once the peace is in force and Madrid has idle units"
- "`farms` starts when Manpower is below the cheapest recruit"
- "… and on turn 4 regardless, with the plain line"
- "`manifest` starts on turn 4 with Sevilla unheld and a free slot"
- "… not with Sevilla and Córdoba held"
- "`won` starts on a game-over the viewer won"

**`machine.test.ts`** (update):
- "at most two lessons a turn, the second after the first is done"
- "a lesson begun and left is not shown again next turn"
- "Skip ends the run"
- "Done on the won line finishes and remembers it"
- "first-orders on the tutorial board targets Andalucía from a place that reaches it" (`courseOf` with focus: the target is a goal territory, and the origin's offers include it)

**`goalPlaces`:** reads `holds-city` and `holds-territory`, and returns empty lists for a side with no goal.

**Acceptance:**
- The gates pass.
- The two tutorial e2e specs pass.
- Each lesson's trigger is covered by a test that sets only state.
- Record playtest suspicions:
  - lesson pointers that may hide on a 320 px phone;
  - whether the North's answer to the peace arrives within the same turn or the next.

---

## Card `e2e` (Sonnet), last

**Owns:** `e2e/capture.spec.ts`, `e2e/visual.spec.ts`, and the new capture specs for the new screens, and `e2e/baselines/` when Docker is available (otherwise CI's workflow renders them at ship time).

### Build steps

1. `capture.spec.ts`: add `@capture` shots, each at desktop 1440×800 and `mobile-chromium` 390×844, named as the file's existing captures are:
   - `menu`;
   - `menu-landscape` (844×390);
   - `settings`;
   - `credits` (all sections closed), and `credits-software` (Software open);
   - `tutorial-turn1` (Tutorial started, first ring shown);
   - `tutorial-air` (driven by a `goalsFixture`-style state injection, if the harness has one; otherwise skip it and report).
2. The lobby captures go in `onlineHarness.ts`-driven `@capture` tests:
   - `lobby-sides` (host, guest not ready);
   - `lobby-chat` (two lines, unread badge on the other tab);
   - `lobby-ready` (guest ready, Start enabled).
3. `visual.spec.ts`: add `menu` (390×844) and `credits` (closed) to the compared screens, following the file's own pattern. Render the baselines with `npm run e2e:baselines` if Docker is available; otherwise say so, and CI's workflow renders them at ship time.
4. Run `npm run e2e:capture` once. Look at each new desktop and phone shot, and list in the report anything clipped, overlapping or off-centre.
5. `npm run e2e:density`: report that the rows in view are unchanged.

**Acceptance:**
- The capture run passes.
- `npm run test:e2e` passes (minus the visual comparisons awaiting new baselines, which are listed by name).
- The report lists every new capture path under `build/e2e`.
