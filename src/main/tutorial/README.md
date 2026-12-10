# The guide

A pointed walk through the tutorial scenario (`spanish-civil-war-1936-tutorial`), one line a step. `machine.ts` is pure (state in, step out); `lessons.ts` lists the lessons; `steps.ts` and `lessonSteps.ts` hold their steps as data; `facts.ts` holds what the lessons ask of the board; `Tutorial.tsx` (loaded lazily by `Loader.tsx`) draws it; `state/tutorialSlice.ts` keeps the run; `memory.ts` remembers on the device that it was finished or skipped.

## What a lesson is
One mechanic, shown when the player meets the problem it solves: Air Support when an attack needs it, farms when manpower runs low, a peace with the North, the Manifest, the win. A lesson has an id, a `starts` test on the board (never on the screen alone) and steps. At most two lessons begin a turn (`lessonsPerTurn`), the second once the first is done; the `won` lesson is outside that count. A lesson begun and left is not shown again. The run stays open until the player wins and presses Done, or skips.

Nothing here names a scenario id, a faction or a development: the goal, the seat, the unit and development types are read from the scenario (`goal.ts`, `facts.ts`). The farms lesson finds its resource from the data too: the one the side can pay for the fewest of its dearest recruit with (`scarceResource` in `facts.ts`).

## Adding a lesson
1. Add its id to `LessonId` and its step ids to `StepId` in `state/tutorialSlice.ts`.
2. Add its lines (at most about eight words) to `i18n/en/tutorial.ts`.
3. Write what it asks of the board in `facts.ts`, judged on the state at the start of the turn (cache costly answers with `memo`).
4. Add its steps to `lessonSteps.ts` (`applies`, `done`, `show`). `done` is judged on what the player did, in any order, and also counts the lesson's own goal, so doing it early finishes it.
5. Add the lesson to `lessons.ts` in order, with its `starts`.
6. If a step points into a card or bar, add an `ElementName` and its selector(s) to `targets.ts` (list a control's states in order; prefer `data-*` attributes and roles) and a case to `pieces.test.tsx`.
7. Add a case to `src/test/tutorial/lessons.test.ts` that sets only state and shows the lesson starts, and that it does not start before then.

Guard: the guide only starts when asked (`tutorialWanted`, from Start or Menu) and only for a game `canGuide` accepts: local ids (`local-...`), the tutorial scenario, one person at the device. Online games never match.
