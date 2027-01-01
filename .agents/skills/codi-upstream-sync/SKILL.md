---
name: codi-upstream-sync
description: Diagnose and fix the nightly Upstream sync workflow that merges pingdotgg/t3code into Codi, catch main up with upstream by hand, and land or repair the upstream-sync branch and pull request. Use when the sync failed, main is far behind upstream, or the upstream-sync pull request needs landing. For the merge rules themselves, use codi-upstream-merge.
---

# Codi upstream sync

`.github/workflows/upstream-sync.yml` merges `pingdotgg/t3code` main (upstream, "T3 Code")
into this fork (Codi) every night. Read its header comment first: it describes the steps and
the secrets. This skill holds what that file does not: how to find out why a run failed, the
failures seen so far, and how to do the merge by hand.

## Conflict policy

[codi-upstream-merge](../codi-upstream-merge/SKILL.md) holds the maintainer's policy and the
fix patterns. The workflow passes that file to its Claude step as the prompt, so edit the policy
there, not in the workflow. In short: upstream wins; the fork keeps Telescope, i18n `t()` calls
and a few named assets; a change to Telescope's design goes to a pull request.

## Diagnose a failed run

1. List runs: `mcp__github__actions_list` with `resource_id: upstream-sync.yml`. A scheduled run
   starts about 7 hours after its 02:00 UTC cron; a run that has not appeared yet has not failed.
2. Read the failed job with `mcp__github__get_job_logs` (`failed_only`, `return_content`). The
   tool returns at most 5000 lines, and the run-log zip host is blocked from cloud sessions. A
   long `check:changed` pushes typecheck errors out of the tail. Then reproduce instead:

   ```bash
   git fetch upstream main
   U=$(git rev-list -1 --before="<run start, UTC>" upstream/main)
   git rev-list --count <run head sha>..$U   # must equal "Upstream is N commits ahead"
   git checkout -B probe <run head sha> && git merge --no-edit $U
   ```

3. Find the step that failed: the merge, Claude's conflict step, or `check:changed`. Match the
   error against the table below before reading code.

## Failures seen so far

| Symptom                                                                                         | Cause                                                                                                                                                                                                                        | Fix                                                                                                                                                                                                                                               |
| ----------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `You've hit your weekly limit`                                                                  | `CLAUDE_CODE_OAUTH_TOKEN` quota                                                                                                                                                                                              | Re-run after the reset. Not a workflow bug.                                                                                                                                                                                                       |
| Merge step reports `Failed to authenticate: OAuth token revoked`                                | Claude Code can no longer use the saved token                                                                                                                                                                                | Run `claude setup-token` and replace the repository secret `CLAUDE_CODE_OAUTH_TOKEN` before retrying.                                                                                                                                             |
| Browser tests: `Executable doesn't exist ... chrome-headless-shell`                             | Runner has no Chromium                                                                                                                                                                                                       | The workflow installs it before `check:changed`.                                                                                                                                                                                                  |
| A test expects `Codi` but gets `T3 Code` (or the reverse)                                       | The rename hit an expected value but not its input, e.g. a spaced fixture `"  T3   Code "` or `T3%20Code`                                                                                                                    | Add the test file to `SKIP_PATH` in `rebrand-codi.mjs`, or widen its pattern (it already covers `T3%20Code`).                                                                                                                                     |
| The rename touches text that must name upstream                                                 | README's "fork of T3 Code", the desktop-release skill's "official T3 Code app"                                                                                                                                               | Add the path to `SKIP_PATH`.                                                                                                                                                                                                                      |
| Claude leaves `agentContextBudget.json`                                                         | Generated byte counts; both sides changed them                                                                                                                                                                               | Take theirs. `scripts/refresh-agent-context-budget.ts` measures again after the rename.                                                                                                                                                           |
| Claude leaves a test that the fork quarantined                                                  | Upstream rewrote a test that has `// quarantine: #N` + `it.skip`                                                                                                                                                             | Take upstream's test, put the same quarantine on its new name.                                                                                                                                                                                    |
| Dozens of `unknown in the requirements channel` errors in `binCli.ts` and CLI tests             | One real error collapses the server layer's type. Look for it: `TS2554: Expected 0-20 arguments, but got 21`                                                                                                                 | Effect's `pipe` takes at most 20 arguments. Group the fork's arguments into one helper, like `provideTelescope` in `server.ts`. Do not split the pipe: the formatter reindents it and every later merge conflicts.                                |
| A merge renumbers or moves a migration, or startup says `would skip required schema migrations` | Upstream and Codi used the same migration id. The migrator skips every id up to the highest one recorded                                                                                                                     | Codi's migrations have their own table (`CodiMigrations.ts`, `Migrations/codi/`). Take upstream's migrations as they are; never renumber a shipped one.                                                                                           |
| `vp install`: `ERR_PNPM_LOCKFILE_MISSING_DEPENDENCY`, "Broken lockfile: no entry for ..."       | Git merged `pnpm-lock.yaml` without a conflict, but the result misses entries                                                                                                                                                | Restore `pnpm-lock.yaml` from `upstream/main`, then run `vp install --no-frozen-lockfile`. The mobile app uses a local peer that `--fix-lockfile` rejects.                                                                                        |
| `settingsSearch.test.ts`: "locale keys whose English matches the catalog"                       | Upstream added, removed or reworded a catalog item in `settingsSearch.ts`                                                                                                                                                    | Every item needs `settings.items.<id>` and `settings.itemTerms.<id>` in `en.json` and `zh-CN.json` matching the catalog. Remove keys of deleted items.                                                                                            |
| Both sides add a struct or object at the same spot and the result does not parse                | The two sides share one closing `});` after the conflict markers                                                                                                                                                             | Keep both, and close the first one before the second starts.                                                                                                                                                                                      |
| `TIMEOUT  test (N files)  killed after 900s`, then `check:changed failed` in Land               | A timeout exits non-zero, so the merge never counts as passed                                                                                                                                                                | The workflow sets `CHECK_CHANGED_TIMEOUT=3000` on the check step.                                                                                                                                                                                 |
| Cursor's `adapter.test.ts`: `sandboxing is not supported in this environment`                   | AppArmor on GitHub's Ubuntu runners blocks unprivileged user namespaces                                                                                                                                                      | `sudo sysctl -w kernel.apparmor_restrict_unprivileged_userns=0` before the tests, here and in `ci.yml`'s Test job.                                                                                                                                |
| Merge step: `vp: Failed to prepare child process PATH: Install error: key must be a string`     | `package.json` conflicted; the vp `node` shim parses it before running any script                                                                                                                                            | The Merge step puts the real binary's directory (`node -p process.execPath`, taken before the merge) first in `PATH`. Keep `node scripts/...` literal there, or knip stops seeing the script.                                                     |
| `CONFLICT (modify/delete)`                                                                      | Upstream deleted a file the fork edited (e.g. `WelcomeWizard.tsx`)                                                                                                                                                           | Upstream wins: `git rm` it, then fix the fork's references.                                                                                                                                                                                       |
| Claude's last message asks for approval of a scan or script, and every conflict took upstream   | The job's shell refuses loops, command substitution and script files, and Claude stopped instead of going on                                                                                                                 | The merge skill tells Claude to use single commands. The workflow now fails when Claude leaves most conflicts, so nothing is saved. Delete a bad `upstream-sync` branch before the next run.                                                      |
| `FAIL  i18n`: `catalog check failed`, only locale files differ                                  | The merge brought back upstream's old keys in locale catalogs while `en.json` already had the renamed ones. If the script moves nothing, one English text has several keys (a different `context`) whose translations differ | `node scripts/rekey-i18n-catalogs.mjs` with `upstream/main` fetched, then `vp fmt` the catalogs. Never fix it with `i18n:generate`: that replaces the translations with English. Move entries the script leaves by hand, matching each `context`. |
| `pull request create failed: ... not accessible by personal access token` then `by integration` | `gh` selected `pingdotgg/t3code` after the upstream fetch, or the PAT lacks Pull requests on Codi                                                                                                                            | Check that Land sets `GH_REPO` to `github.repository` first. If it already targets `TONiiV/Codi`, verify Pull requests (read and write) on `UPSTREAM_SYNC_TOKEN`. The branch is still pushed.                                                     |

## Catch up by hand

Use this when main is far behind or the nightly run keeps failing on the same thing.

1. Start from current main on a local branch, and merge with the bot identity the workflow uses:

   ```bash
   git fetch origin main && git fetch upstream main
   git checkout -B sync-work origin/main
   git config user.name "github-actions[bot]"
   git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
   git merge --no-edit upstream/main
   git checkout --theirs apps/server/src/provider/agentContextBudget.json
   git add apps/server/src/provider/agentContextBudget.json
   node scripts/resolve-rebrand-conflicts.mjs   # resolves rename-only conflicts
   ```

2. Resolve the rest by the policy. Sort them first: for each conflicted file, compare the fork's
   side with `Codi` turned back into `T3 Code` against the merge base. A fork side that differs
   only by the rename takes upstream's side. For i18n files, take upstream's JSX and put back the
   fork's `t()` calls where the key exists; leave text upstream added as English.
3. `pnpm-lock.yaml`: resolve `package.json` files first, then
   `git checkout --theirs pnpm-lock.yaml && vp install --no-frozen-lockfile`.
4. Commit and re-apply the rename:

   ```bash
   git commit --no-edit --no-verify
   node scripts/rebrand-codi.mjs
   node scripts/rekey-i18n-catalogs.mjs
   node scripts/refresh-agent-context-budget.ts
   git diff --name-only | xargs -r vp fmt --no-error-on-unmatched-pattern
   git commit -qam "chore: re-apply the Codi rename after the upstream merge" --no-verify
   ```

5. Run `CHECK_CHANGED_TIMEOUT=3000 vp run check:changed upstream/main`. Fix what the merge broke
   in a separate commit.
6. Before pushing, fetch `origin main` again. If it moved, redo the merge on the new main and
   reuse your resolutions with `git checkout <old merge commit> -- <conflicted files>`. Then
   `git diff <old tip> HEAD` must show only the new main commits.
7. Push to main with `git push origin HEAD:main`, then `git config --unset user.name` and
   `git config --unset user.email`.

## Cloud container traps

These cause failures that are not in the code. Check CI's result for the same tests before you
chase them.

- The container has Node 22, the repo wants Node 26: `DisposableStack is not defined` and
  `Invalid regular expression ... (?i:` come from that. So do tests that need Electron's
  download, `ssh-keygen`, `tailscale` or partial-clone git.
- `vp` is not installed, and `curl ... | bash` is blocked. Install the pinned version from npm
  (`npm i -g vite-plus@<version in pnpm-workspace.yaml>`). Then put the repo's own
  `node_modules/.bin` first in `PATH`; the global `vp` loads its own vitest, and tests fail with
  "Vitest failed to find the current suite".
- `cdn.playwright.dev` is blocked. For a local run only, link the preinstalled browser to the
  revision Playwright wants, and remove the link afterwards:

  ```bash
  ln -sfn /opt/pw-browsers/chromium_headless_shell-<installed> \
    ~/.cache/ms-playwright/chromium_headless_shell-<wanted>
  ```

- `check:changed` kills the test step after 900s on 4 cores. Set `CHECK_CHANGED_TIMEOUT=3000`.
- The session's GitHub app may not have Actions write, so `run_workflow` returns 403. Ask the
  maintainer to press Run workflow, and say a re-run checks out the latest main again.

## Landing

- Checks pass and Telescope's design is untouched: the workflow pushes to main.
- Otherwise it pushes the `upstream-sync` branch and opens or updates a pull request, and the
  next run continues from that branch. Merge that pull request with **Create a merge commit**,
  never squash: a squash drops upstream's commits from main's history, and the next merge
  conflicts on all of them again.
- `UPSTREAM_SYNC_TOKEN` needs Contents, Workflows and Pull requests (read and write). Without
  Pull requests the workflow falls back to `GITHUB_TOKEN`, and that pull request starts no CI.
