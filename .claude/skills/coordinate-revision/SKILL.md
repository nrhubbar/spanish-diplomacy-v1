---
name: coordinate-revision
description: Run a milestone revision from its tasks doc: branches and worktrees, worker briefs, one review per workstream, merges, full checks and the squash into the milestone commit. Use after revision-kickoff.
---

Read `CLAUDE.md` and the revision's tasks doc first. Start Claude Code in the repository (`spanish-diplomacy-v1`), not its parent, or the project agents (`diff-reviewer`), skills and hooks don't load.

## Set up
1. Integration branch `m<N>r<R>` from the previous milestone commit; commit the tasks doc there.
2. Shared foundations first (components or helpers several workers need): commit them on the integration branch before branching, so workers don't build them twice.
3. One branch and sibling worktree per worker: `git branch m<N>r<R>-<name> m<N>r<R>`, then `mise x -- git worktree add ../spanish-diplomacy-v1-m<N>r<R>-<name> m<N>r<R>-<name>` (git-lfs comes from mise), then `ln -s ../spanish-diplomacy-v1/node_modules ../spanish-diplomacy-v1-m<N>r<R>-<name>/node_modules`.

## Brief each worker (background general-purpose agent)
Models: workers run on Sonnet; Opus only for a card the tasks doc marks as needing it (rare). Reviews, the supervisor and advice run on Opus.
Give: its worktree and branch; the docs to read; its items with file pointers; a **Don't touch** list naming the files other workers own; the device constraints; and these rules:
- no sub-agents, no `npm run sim` unless the owner asked, no Playwright except the e2e worker, never push, never bare `git stash`, stage by path;
- strings in i18n catalogs (no "and" in headings or buttons), colours as `hsla(...)`;
- gates: `npm run lint` 0 errors, `npm run typecheck`, focused `npx vitest run <files>` while iterating, the full `npm run test:unit -- --coverage.reportOnFailure --testTimeout=60000` once at the end, `npm run build`, `npm run budgets:check`; UI workers also `npm run e2e:density` (skill: `phone-density`);
- commit on its branch (`feat(<name>): ...`, ending with the Co-Authored-By line); report files, behaviour, tests, gate numbers and anything left, with SendMessage to main if the final report could be lost.

Workers with shared files: say who owns each, and have one export a helper the other uses (name it in both briefs).

## Review, merge, verify
1. When a worker reports, launch one read-only review (agent `diff-reviewer`, Opus) on `git diff m<N>r<R>...m<N>r<R>-<name>`, with the spec and a list of the risky areas. Send real findings back to the same worker (SendMessage); merge only after its fixes.
2. Merge with `git merge --no-ff` into the integration branch (skill: `merge-slice`), resolving conflicts by keeping both sides' intent; typecheck after each merge. Remove the worktree, keep the branch.
3. Last worker: `e2e`, which updates the Playwright specs and captures for the revision's screens (Playwright needs `libxdamage1 libgbm1 libxkbcommon0` on this WSL machine).
4. Full checks on the integration branch: lint, typecheck, `test:unit` with coverage, `spec:check`, build, `budgets:check`, `test:e2e` (only visual-baseline mismatches may fail, and only when screens changed).
5. Squash: `git checkout -b m<N>r<R>-commit <previous milestone base>` then `git merge --squash m<N>r<R>` and commit with the milestone message updated for this revision; check `git diff m<N>r<R> m<N>r<R>-commit` is empty.
6. Report to the owner: checks with numbers, what each item became, decisions you made, open issues, and tokens by agent.
