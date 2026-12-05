# The guided first turn

A pointed walk through turn 1 of the real Spain 1936 game, one line a step. `machine.ts` is pure (state in, step out); `steps.ts` is the steps as data; `Tutorial.tsx` (loaded lazily by `Loader.tsx`) draws it; `slice.ts` keeps the run; `memory.ts` remembers on the device that it was finished or skipped.

## Adding a step (for example Manifest or Diplomacy)
1. Add its id to `StepId` in `machine.ts`.
2. Add its line (at most about eight words) to `i18n/en/tutorial.ts`.
3. If it points into a card or bar, add an `ElementName` and its selector(s) to `targets.ts`; a place on the map needs nothing.
4. Add a `StepDefinition` to `steps.ts` (`applies`, `done`, `show`) and put it in the `steps` array in order. `done` is judged on what the player did, in any order; a step with `applies` false is passed over.
5. Add a case to `src/test/tutorial/machine.test.ts`.

Guard: the guide only starts when asked (`tutorialWanted`, from Start or Menu) and only for a game `canGuide` accepts: local ids (`local-...`), the Spain scenario, one person at the device. Online games never match.
