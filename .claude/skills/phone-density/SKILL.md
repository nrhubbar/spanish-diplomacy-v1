---
name: phone-density
description: Measure how much of the place card fits on a phone (unit rows in view, clipped text, tap targets) at 390x844 Standard and Large and at 320x640. Use while building or reviewing any card layout.
---

The owner's rule: on most phones the card shows about 4.5 rows, about 3.75 at Large text. Judge every card layout by it while building, not after.

1. Chromium must start: on this WSL machine it needs `libxdamage1 libgbm1 libxkbcommon0` (ask the owner to run `sudo apt-get install -y libxdamage1 libgbm1 libxkbcommon0` if `ldd ~/.cache/ms-playwright/chromium_headless_shell-*/chrome-headless-shell-linux64/chrome-headless-shell | grep "not found"` lists any).
2. Run `E2E_PORT=<your own port> npm run e2e:density` (`e2e/density.spec.ts`, tag `@density`, excluded from `test:e2e`).
3. It opens Madrid's card (Units) and an enemy place's Invade card at each setting, saves `build/e2e/density/<setting>-<scene>.png` and `.json` (pane height, unit rows fully in view, clipped text, buttons under 44 px), and fails when text is clipped or the rows in view drop below the floor (4 at 390 Standard, 3 at 390 Large, 2 at 320).
4. Look at the screenshots (Read them) before reporting. Report rows in view per setting, before and after your change, and any clipped text or small targets. Fact-icon buttons and nested district headings at 44 px are by design.
5. If you add a new card scene worth guarding, add a test to `e2e/density.spec.ts` in the same shape.
