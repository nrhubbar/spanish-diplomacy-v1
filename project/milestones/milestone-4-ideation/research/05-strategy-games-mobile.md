# Strategy and board games on phones and tablets: what to learn

Evidence labels: **Seen** = visible in a screenshot I opened. **Sourced** = stated by a review, developer page or listing (links in section 5). **Recall** = my own knowledge of the game, not checked this session; treat as a lead. The screenshots are store marketing images, so most show a promo caption and few show a true "selected" state. Paths are under `research/screens/`; rights holders are in `screens/sources.md`.

Not covered: Battle of the Bulge, Drive on Moscow, Twilight Struggle, Unity of Command, Panzer Corps and Backstabbr. Shenandoah's iPad wargames and Unity of Command have no current store listing I could find; no screenshots were obtained, and the Shenandoah review pages gave only general praise (section 5). Backstabbr is a website; I found no mobile-specific review.

## 1. Per game

**Hex of Steel (tablet and phone, has a 1936 Spain scenario).** Tap a unit counter: it gets a bracket, red crosshairs mark enemies it can hit, and a bottom-left panel shows its name and stats (Seen). Action buttons run in two vertical strips on the left and right edges; end turn is a round hourglass at bottom right (Seen). Battle events scroll as a text list on the right. The screen is very dense: about 30 counters plus a top menu bar of tiny text (Seen). The developer says there are no tooltips because "there is no such thing as hover on mobile"; players point to a manual and complain they cannot find resupply or upgrade (Sourced). A UI-scale setting exists; two-finger touches once deselected units and attacks once ran over by accident (Sourced). Landscape. Text is small. Files: `hex-of-steel/hex-of-steel-tablet-1.jpg`, `-tablet-2.jpg`.

**Axis & Allies 1942 Online (phone and tablet).** Territories hold small unit icons with count badges. The order being given is drawn as yellow arrows from source units to the target, which shows a "11" attack marker (Seen). Top bar: round, phase dots (combat is phase 2 of 5), a power bar, a menu. End Phase is a large red button with an arrow, bottom right, labelled HOLD, which suggests press and hold to commit (Seen label; behaviour Recall). Reviews: an early UI was criticised and a later patch overhauled it (Sourced). Landscape. Icons are small on a phone. Files: `axis-allies-1942-online/axis-allies-1942-online-phone-1.jpg`, `-phone-2.jpg`.

**Sid Meier's Civilization VI (tablet and phone).** Tap selects; drag a unit to a tile to move or attack; press and hold shows tooltips; pinch zooms; one finger scrolls (Sourced, community FAQ). The tablet shot shows a large circular end-turn and "choose research" button at bottom right, a vertical stack of round icon buttons on the right edge, and city banners on the map; the phone shot has a cramped top resource bar (Seen). Reviewers call the port well done (Sourced). Landscape. Top bar text is tiny on a phone. Files: `civ6/civ6-phone-1.jpg`, `civ6-tablet-2.jpg`.

**ROME: Total War (tablet).** Feral says UI uses taps, holds and swipes; hold is reserved for tooltips; campaign and battle orders are drawn as paths, with the aim that the player feels like a general drawing on a map (Sourced). Seen: a bottom strip of building or unit cards, a row of round action icons, and a pause and speed control in battle. Players report hold-and-tap formation control was hard until shown, and "fiddly" controls (Sourced). Landscape. Files: `rome-total-war/rome-total-war-tablet-1.jpg`, `-tablet-2.jpg`.

**Through the Ages (tablet).** A card row across the top, a resource strip, and a player list down the right (Seen). Tapping a card opens a large card with a list of plain-language choices ("Build a new Age II lab", with its cost) in big brown buttons (Seen). End Turn plus Undo and Redo sit bottom right (Seen). The listing advertises an interactive tutorial and a suggestion system (Seen caption). Landscape. Text is readable on tablet; the top card row is small. Files: `through-the-ages/through-the-ages-tablet-1.jpg`, `-tablet-2.jpg`.

**RISK: Global Domination (phone and tablet).** Territories are coloured with a numbered army disc on each; a side column lists players; the menu is a few round icons at top left (Seen). The tap-source, tap-target, pick-dice flow is Recall. The map picker uses big list rows with a green check and big side arrows (Seen). Landscape. Discs are large and readable. Files: `risk-global-domination/risk-global-domination-phone-1.jpg`, `-tablet-2.jpg`.

**The Battle of Polytopia (phone and tablet).** Square-ish tiles, one chunky unit per tile; tap a unit and its reachable tiles light up, then tap one to move or attack (Recall; the screenshots show only the art). Few buttons and hardly any text. End turn is a corner button (Recall). Very low density. Files: `polytopia/polytopia-phone-1.jpg`, `-tablet-2.jpg`.

**Scythe Digital Edition (phone and tablet).** Seen: tapping a hex opens a small floating pop-up menu of green action tiles ("Upgrade") right at the unit; the player mat of four action columns runs along the bottom; Speed Up and round marker bottom right. Reviewer: tiles and text "crammed together" so wrong taps are easy (Sourced). Landscape. Files: `scythe-digital/scythe-digital-phone-1.jpg`; `-tablet-2.jpg` is faction art only.

**Root (tablet and phone).** Map clearings with small piece icons and tiny count badges; a gold diamond marks a contested spot; a "?" card and a cog in the corners (Seen). Phone shot is a battle cut-scene only. Interaction detail is Recall. Landscape. Icons are small. Files: `root/root-phone-1.jpg`, `root-tablet-2.jpg`.

**Age of History II (phone and tablet).** Tap a region and a side panel opens at the right with name, ruler, stats and "Add Player" buttons; Back, Options and Play are big bottom corner buttons (Seen). Pure tap-the-map selection, no menus on the map. Many tiny region labels and flags. Landscape. Files: `age-of-history-2/age-of-history-2-phone-1.jpg`, `-tablet-2.jpg`.

## 2. Pattern table

| Pattern | Games | Fit for 55+ non-technical |
|---|---|---|
| A. Tap thing on map, then a side or bottom panel with big labelled buttons for that thing | Age of History II (panel), Hex of Steel, Civ VI, Through the Ages (action list), Rome | Good if the buttons carry words and are about 48 px or more |
| B. Tap source, then tap a highlighted legal target (no dragging) | Polytopia, RISK, Hex of Steel, Axis & Allies (arrows) | Good. Highlighting removes guessing; no precision needed |
| C. Draw or drag a path or unit | Rome, Civ VI drag, Axis & Allies arrows | Poor to medium: needs precision and a steady hand; offer tap as the alternative |
| D. Small pop-up menu at the unit (Scythe) | Scythe | Medium: it covers the map and the targets are small |
| E. Press and hold for details | Rome, Civ VI, Hex of Steel (no tooltips) | Poor: not discoverable. Use a visible "info" mode or an "i" button |
| F. Card or panel with plain choices and costs | Through the Ages | Very good for text-heavy decisions |
| G. One big, always-in-the-same-corner End Turn button; Undo beside it | Axis & Allies, Civ VI, Through the Ages, Hex of Steel | Very good; Undo makes mistakes safe |
| H. Many small icons or numbers laid over the map | Root, Hex of Steel, Axis & Allies | Poor on a phone: needs zoom |
| I. Pan and pinch to zoom | All | Medium: older users pinch less accurately; add plus and minus buttons |

## 3. How the games handle specific problems

- **Stacks.** Number badges on one icon (Axis & Allies, RISK, Root, Hex of Steel one counter per hex). Seen in Axis & Allies: several units in one territory still appear as separate small icons and become cluttered. Best fit: one marker with a number, then a list sheet on tap (Recall; no game verified doing this).
- **Odds before attack.** I could not verify any of these games showing odds in the screenshots; Hex of Steel shows red target marks only. Axis & Allies 1942 Online offers dice modes (Sourced) but I saw no odds panel. Treat "show a plain-English forecast" as an open design choice, not a copied pattern.
- **Long text.** Hex of Steel sends rules to a manual and its users get lost (Sourced). Through the Ages shows a card plus a short list of options with costs (Seen), which reads far better.
- **Zoom levels.** Civ VI and Rome use pinch and show banners and icons at all zoom levels; Rome shows buildings only when zoomed (Seen/Sourced). Age of History II shows tiny labels at all levels (Seen). Hiding detail until zoomed is common but untested for older users here.
- **Turn reports and battle results.** Hex of Steel lists events in a right-hand text column (Seen: "was destroyed", "has low health"). Root and Rome play animated fights (Seen). No game here was seen with a full-screen written report; this is a gap for the project to fill.
- **Onboarding.** Through the Ages: interactive tutorial plus suggestions (Seen caption). Civ VI: a "new to mobile" tutorial that reviewers found slightly awkward (Sourced). Polytopia: little tutorial (Sourced, guide). Hex of Steel: manual only, which players complain about (Sourced).

## 4. Copy and avoid

**Copy**
1. One big End Turn button in one fixed corner, with Undo beside it (Through the Ages, Civ VI).
2. Tap a thing, then a panel of plain-language buttons that say what each costs (Through the Ages).
3. Highlight every legal target after selecting (Polytopia; Hex of Steel red marks).
4. Side panel for a tapped region with name and key numbers (Age of History II).
5. Show a committed order on the map as an arrow or marker (Axis & Allies).

**Avoid**
1. Hold-to-see-details with no visible alternative (Rome, Civ VI; Hex of Steel has none at all).
2. Tiny top-bar numbers and icon-only buttons (Civ VI phone, Hex of Steel).
3. Floating pop-up menus on the map with small tiles (Scythe).
4. Counters and badges too small to tap, especially in crowded areas (Root, Hex of Steel).
5. Pointing people to a manual for core rules (Hex of Steel).

## 5. Reviewer and player complaints, with sources

- Small text and buttons on phones are the commonest complaint: Armello's text on a 6.2-inch screen hurt the reviewer's eyes ([Kotaku](https://kotaku.com/armello-is-great-on-switch-if-you-can-read-the-tiny-te-1829494796)); Scythe's pieces and text "crammed together" so that wrong items get tapped ([GeekTyrant](https://geektyrantindustries.squarespace.com/news/review-scythe-digital-edition-on-ios-isnt-the-cream-of-the-crop)). A search summary also cites Ark Nova and Everdell phone reviews with "tiny text and tiny buttons"; I did not open them.
- Desktop UI that did not transfer: Feral admits the 2004 Rome UI "didn't transfer fantastically" to Retina ([Feral](https://www.feralinteractive.com/en/news/building-rome-the-touch-controls-of-rome-total-war-on-ipad/)); App Store reviewers call Rome controls "fiddly" and a Pocket Gamer review calls the pause button the game's saviour ([Pocket Gamer](https://www.pocketgamer.com/rome-total-war/review/)).
- No hover on touch means missing help: Hex of Steel's developer says so, and players cannot find resupply or upgrade ([App Store listing](https://apps.apple.com/us/app/hex-of-steel/id1532682161?uo=4)).
- Accidental input: Hex of Steel changelog fixes accidental overruns during attacks and two-finger deselection (same listing).
- Early Axis & Allies Online UI was criticised, then overhauled ([Turn Based Lovers](https://turnbasedlovers.com/review/axis-allies-1942-online-preview/), [Beamdog](https://www.beamdog.com/news/ipad-launch-new-languages-new-season/)).
- Praise: Civ VI's touch port was called about as good as a PC port could be ([Christian Post roundup](https://www.christianpost.com/trends/sid-meiers-civilization-vi-for-ipad-reviews-top-marks-for-a-port-well-done.html)); Battle of the Bulge's tabletop-style counters are easy to drag, and it plays well on an iPad mini ([TouchArcade](https://toucharcade.com/2013/01/14/battle-of-the-bulge-review/), via a search summary; page itself blocked).
- Civ VI touch rules (tap select, drag to move or attack, hold for tooltips, pinch zoom) from the [CivFanatics FAQ](https://forums.civfanatics.com/threads/civilization-vi-ipad-faq.628678/).
- Backstabbr: a "support" and "convoy" button under the map for mobile users, and it accepts illegal orders on purpose, with a sandbox to test ([Backstabbr how to play](https://www.backstabbr.com/how-to-play)).

## Implication

Build on three patterns: (1) tap an area, then one panel of big labelled buttons for it; (2) tap a button, then tap a highlighted target; (3) one fixed End Turn with Undo and a final confirm. Show details through a visible "i" button, never hold-only.
