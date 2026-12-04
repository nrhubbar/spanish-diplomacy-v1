import { addMessages } from "../index";

/**
 * The guided first turn: one short line a step, never a paragraph. Add a step's line here, beside
 * its entry in `tutorial/steps.ts` (see `tutorial/README.md`).
 */
export const tutorial = addMessages({
  "tutorial.open": "Tap {place}.",
  "tutorial.tick": "Tick your units.",
  "tutorial.attack": "Attack {place}.",
  "tutorial.recruit": "Recruit at {place}.",
  "tutorial.end": "End your turn.",
  "tutorial.send": "Send your orders.",
  "tutorial.report": "Open a battle.",
  "tutorial.skip": "Skip",
  "tutorial.skipLabel": "Skip the guide",
  "tutorial.step": "Step {step} of {total}",
  "tutorial.stepShort": "{step}/{total}"
});
