# Finding and Making Test Screenshots (SOP)

Use this guide when you need images of the real, current app: for a design review, a mockup base, a bug report, or to check a UI change by eye. Every path is relative to the repository root.

## The four kinds of screenshot

| Kind | Where it lands | How it is made | Committed? |
|---|---|---|---|
| **Review captures**: every screen and state, desktop and phone | `build/e2e/screenshots/<project>-<NN-name>.png` | `npm run e2e:capture` (tests tagged `@capture` in `e2e/capture.spec.ts`) | No, `build/` is ignored. Regenerate them. |
| **Visual baselines**: the pixel-compared reference images | `e2e/baselines/<project>/<name>.png` | `e2e/visual.spec.ts`; update the desktop ones with `npm run e2e:baselines` (renders in the Linux container, needs Docker), but only when the change is intended | Yes |
| **Failure evidence**: what a failing test saw | `build/e2e/test-results/<test>/` (screenshot and trace); HTML report in `build/e2e/playwright-report/` | Any `npm run test:e2e` failure (`screenshot: only-on-failure`, `trace: retain-on-failure`) | No |
| **Design images**: mockups and reviewed captures kept with the docs | `project/milestones/**/images/*.webp`, `project/milestones/*.png` | Mockup scripts (see the last section) | Yes |

`<project>` is a Playwright project from `playwright.config.ts`:
- `chromium` is the desktop at 1440 × 800;
- `mobile-chromium` is a Pixel 7.

Captures run on these two. `test:e2e` runs desktop Chromium only, so the phone baselines are not checked at the moment.

## Getting fresh review captures

```sh
E2E_PORT=5291 npm run e2e:capture
ls build/e2e/screenshots
```

- **Always set your own `E2E_PORT`.** Off CI, Playwright reuses any server already on the port, which defaults to 5173. That server may belong to another checkout or session and serve different code.
- **Check the timestamps** (`ls -la build/e2e/screenshots`) before trusting a capture. Old files stay until a run overwrites them.
- **A full run takes about 30 seconds** and also starts Vite in `e2e` mode.

## What each capture shows

The number orders captures by the player's journey. Look at the test in `e2e/capture.spec.ts` for the exact steps.

| Capture | Screen |
|---|---|
| `01-home`, `02-setup` | Start and game setup |
| `03-planning` | Turn 1 planning at rest: the map alone, with one marker per side |
| `04a-place-card`, `04b-place-card-contested` | The card for Madrid, then for contested Andalucía |
| `05a-more` to `05e-briefing` | More, then its Rules, Legend, Map layers and Briefing cards |
| `06a-settings`, `06b-settings-large`, `06c-planning-large` | Settings at Standard and at Large, and the planning screen at Large |
| `07-report-turn-1` | The Report before any turn is over (the scores) |
| `08a-results` to `08d-results-map` | The results screen: the turn report, a battle card, the Orders card, the map alone |
| `09-report-turn-2` | Last turn's Report from the bottom bar on turn 2 |
| `10-resource-detail` | The Funds chip's detail in the top bar |
| `11-handoff` to `13b-game-over` | Hot-seat hand-off, a move, and game over (tiny-front fixture) |
| `14a`–`14e` | Weather and the turn timer: setup, planning, paused, ten seconds, time ran out |
| `15-relief-*` | Relief close-ups at the deepest zoom, device pixel ratio 2 (desktop only) |
| `16-markers-deepest` | Markers at the deepest zoom over Madrid |
| `17a`–`17j` | The order flows: the place card's More…, Move or attack's targets with their pins, the forecast, the order given, Invade, Recruit, Build, Fly, a raid's districts, the Orders list |

## Adding a capture

- **Add the test to `e2e/capture.spec.ts`** and put `@capture` in its title. `npm run test:e2e` runs everything without that tag, so an untagged capture test would run in `verify`.
- **Reuse `capture(page, "NN-name")` and `waitForMap(page)`.** The map is not ready until the terrain layer reports `data-renderer="webgl"` and `data-refined="true"`.
- **Pick the next free number,** and keep names short and kebab-case.

## Making mockups from the real app

There are two pipelines, both in `project/milestones/milestone-3-ideation/`:

| Pipeline | What it does |
|---|---|
| `mockups/render.mjs` | Draws HTML/CSS mockups over base captures. It copies them from `build/e2e/screenshots`, falling back to `e2e/baselines/chromium`. Static, good for one isolated idea. |
| `ux-pass/render.mjs` | Drives the live app with Playwright, injects mock UI into the real map SVG and Orders pane with the app's own classes, then captures each option. Features stack, so every image shows the others too. Use this when designs interact. |

Both write WebP to the milestone's `images/` folder. A mockup must never change `src/`, `assets/maps` or the map checksums.
