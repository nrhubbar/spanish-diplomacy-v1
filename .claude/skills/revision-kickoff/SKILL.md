---
name: revision-kickoff
description: Turn the owner's playtest list into a question page with mockups, collect the answers, and write the revision's tasks doc. Use at the start of a milestone revision, instead of plan mode.
---

The owner prefers one multiple-choice question page, with answers pasted back, over plan mode or canvas boards. One round of questions; then build.

1. **Triage** the owner's list (keep it verbatim) into: bugs (reproduce with a failing test, then fix; no question), decided items (the owner already said what), and real choices. Read just enough code to ground each choice; delegate a broad sweep to one or two Explore agents only when the scope is unclear.
2. **Ask constraints up front**, in the page's first section, whenever a choice touches them:
   - phone space: the place card shows about 4.5 rows, about 3.75 at Large text (`npm run e2e:density` measures it);
   - text size (Standard and Large), tap targets (56/64 px touch, 44/48 px mouse);
   - bundle budget (`project/budgets.json`), whether sims are allowed (only if the owner says), token budget.
3. **Build the page** in `project/milestones/milestone-<N>-rev-<R>-ideation/`:
   - `content.html`: sections opened by `<!-- section:<key> -->`, each with an `<h2>` and `<div class="questions" data-idea="<key>"></div>`; first section lists what is already decided (bugs, decided items) in a table; mockups placed with `{{mock:<name>}}`, two or three per choice, side by side, captioned with what each costs on a phone;
   - `questions.json`: `[{ id, idea, text, context?, multi?, options: [{ label, rationale, recommended? }] }]`, a recommendation on every question;
   - `mockups.mjs` (`export const mockups = { name: "<html>" }`) and `page.css`: phone mockups in the game's colours (see `milestone-4-rev-4-ideation/` for a worked example);
   - `node scripts/build-questions.mjs <folder> "<Title>"` writes `<folder>/questions.html` (git-ignored).
4. **Publish** `questions.html` as an artifact (publish from the file) and give the owner the link: pick options, add notes, press Copy my answers, paste back.
5. **Plan on Opus (Fable rarely), for Sonnet to build.** Cut every workstream down until a Sonnet worker can do it without judgement calls: name the files, the functions, the data shapes, the strings and the tests; settle every design choice in the card (or ask it in the question page); split a card that still needs judgement. Mark a card for Opus only when it can't be cut further, and say why.
6. **Write the tasks doc** `project/milestones/milestone-<N>-rev-<R>-tasks.md` from the answers, in the usual shape: intro and limits (gates, no sims unless asked, no sub-agents for workers, token budget), device constraints, the owner's list verbatim, the owner's choices table, workstreams table (worker, model, owns), base branch. Commit it with the ideation sources on the revision's integration branch.
7. Then run the revision (skill: `coordinate-revision`).
