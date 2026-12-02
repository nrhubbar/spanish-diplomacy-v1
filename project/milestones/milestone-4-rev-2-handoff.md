# Milestone 4 Revision 2: handoff (paused 2026-12-01 17:30 PST)

The owner paused Revision 2 to resume on another machine. Read this, then `milestone-4-rev-2-tasks.md` (the owner's playtest list, how it is read, and the four workstreams).

## Branches (pushed to origin)

| Branch | State |
|---|---|
| `m4r2` | Integration branch: the Revision 1 commit (`3b133f5`, Milestone 4 Rev 1, squashed on top of `main`'s `1c4b10f`) plus the Rev 2 tasks and this note. Passes CI as of Rev 1. |
| `m4r2-buy` | WIP commit: Recruit and Build sections (`screens/cards/RecruitSection.tsx`, `BuildSection.tsx`), about 530 lines. Unfinished; lint, types and tests not yet run. |
| `m4r2-shell` | WIP commit: map stack expansion, top bar turn chip (calendar stub), and related, about 250 lines. Unfinished; not checked. |
| `m4r2-units`, `m4r2-card` | Not pushed: no changes yet (same as `m4r2`). Start them fresh from `m4r2`. |

Note: `main` on the remote does not have `1c4b10f` (the district-focus fix) or the Rev 1 commit yet; both come along as ancestors of these branches. Nothing has been pushed to `main`.

## To resume

1. Fetch the branches; make sibling worktrees `../spanish-diplomacy-v1-m4r2-<name>` for `buy`, `shell`, `units`, `card` (symlink `node_modules`).
2. Brief four workers from section "Workstreams" of the tasks doc (each: no sub-agents, no sim, no Playwright this revision; lint 0 errors, typecheck, `npm run test:unit` with coverage). `buy` and `shell` continue from their WIP commits: reset them with `git reset --soft HEAD~1` first if you want their work uncommitted again.
3. Merge into `m4r2`, run lint, typecheck and unit tests with coverage.
4. Fold into one commit on top of `main`: `git checkout -b m4r2-commit main && git merge --squash m4r2` (this replaces the Rev 1 commit, as the owner asked: amend, one Milestone 4 commit).

Budget for the revision: under 3M tokens (about 0.1M spent before the pause).
