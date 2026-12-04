---
name: ship-milestone
description: Render fresh visual baselines in CI, verify the exact commits on a non-deploying branch, then fast-forward main and watch the deploy. Run only when the owner asks to push or ship.
disable-model-invocation: true
---

Pushing `main` deploys to production. Ask the owner once, right before step 4, with the commits named.

The remote is HTTPS with the `gh` login as this repo's credential helper (`git config --local credential.https://github.com.helper '!gh auth git-credential'`). Run git through `mise x --` so git-lfs is found.

1. **Baselines** (only if screens changed): `mise x -- git push origin <commit-branch>:refs/heads/baselines/<name>`. The "Update visual baselines" workflow renders them in CI's container (this machine has no Docker, and its headless WebGL differs). Wait: `gh run list --limit 4 --json databaseId,name,headBranch,status,conclusion`, then `gh run watch <id> --exit-status`. Download: `gh run download <id> -n visual-baselines -D <fresh scratch folder>`. Look at the images (Read them), copy the `chromium/*.png` files into `e2e/baselines/chromium/`, and commit them on their own (`test: visual baselines for ...`, naming the run id).
2. **Local checks** on the final commits: lint, typecheck, `test:unit` with coverage, `spec:check`, build, `budgets:check`, `test:e2e`.
3. **CI on a verify branch**: `mise x -- git push origin <commit-branch>:refs/heads/<name>-final`; watch its CI/CD run. "Verify game" must pass (it includes Playwright with the new baselines); deploy jobs are skipped off `main`.
4. **Ask the owner**, then fast-forward: confirm `git merge-base --is-ancestor origin/main <commit-branch>`, then `mise x -- git push origin <commit-branch>:refs/heads/main`.
5. **Watch the deploy** (`gh run watch <id> --exit-status`): Verify game, Check infrastructure, Deploy to AWS, Verify production (dye test, then the smoke test plays a turn on the live site). Move local `main` to the pushed commit.
6. Report the run, each job's result, and the branches you pushed (offer to delete `baselines/*` and `*-final`; don't delete them unasked).
