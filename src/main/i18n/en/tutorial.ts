import { addMessages } from "../index";

/**
 * The guide: one short line a step, never a paragraph. Add a step's line here, beside its entry in
 * `tutorial/steps.ts` or `tutorial/lessonSteps.ts` (see `tutorial/README.md`).
 */
export const tutorial = addMessages({
  "tutorial.open": "Tap {place}.",
  "tutorial.tick": "Tick your units.",
  "tutorial.attack": "Attack {place}.",
  "tutorial.recruit": "Recruit at {place}.",
  "tutorial.end": "End your turn.",
  "tutorial.send": "Send your orders.",
  "tutorial.report": "Open a battle.",
  "tutorial.air.open": "Your attack needs air cover. Tap {place}.",
  "tutorial.air.fly": "Fly Air Support over {target}.",
  "tutorial.peace.open": "{target} threatens {place}. Open Diplomacy.",
  "tutorial.peace.offer": "Offer {target} Peace, then send it.",
  "tutorial.march.open": "Peace holds. Tap {place}.",
  "tutorial.march.send": "Send them toward {target}.",
  "tutorial.farms.short": "Men are running short. Tap {place}.",
  "tutorial.farms.plain": "Farms bring more men each turn. Tap {place}.",
  "tutorial.farms.build": "Raise the farms here.",
  "tutorial.manifest.open": "{target} still holds out. Open the Manifest.",
  "tutorial.manifest.pick": "Pick a card to work on.",
  "tutorial.won": "You won the tutorial.",
  "tutorial.done": "Done",
  "tutorial.skip": "Skip",
  "tutorial.skipLabel": "Skip the guide",
  "tutorial.step": "Step {step} of {total}",
  "tutorial.stepShort": "{step}/{total}"
});
