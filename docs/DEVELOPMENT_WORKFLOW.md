# Development and release workflow

Use [AGENTS.md](../AGENTS.md) as the policy and [CURRENT_STATUS.md](CURRENT_STATUS.md) as the latest checkpoint. Follow the exact issue, not an obsolete release plan.

## Start a task

On Dell, open C:\dev\Catalogue-Studio\Development. Verify active processes and Git before editing. Use branches in this checkout for ordinary work. Additional linked worktrees require a clear concurrency need; put them under the single project root. Keep Repository and archived Git metadata intact.

```sh
git status --short --branch
git rev-parse HEAD
git branch --show-current
```

Read existing implementation and tests before changing a module. Use the package lock, Node 24 LTS, cached toolchain. Do not install/upgrade packages to solve an unrelated issue. No production secrets in AI prompts.

## QA ladder

1. Targeted unit/browser tests for the affected behavior; never weaken assertions.
2. npm run typecheck (strict plus unused local/parameter checks).
3. npm test and npm run build:hosted.
4. For browser workflows, run the relevant tests/browser/*.test.mjs via node --test. Set CHROMIUM_PATH if necessary. Use synthetic fixture and disposable profiles. Windows sandbox EPERM is a process-launch failure, not evidence of app correctness; verify on a permitted local runner.
5. For changes in SQL, auth, storage or record contracts: node scripts/run-supabase-acceptance.mjs --check; then the approved pinned Linux amd64 isolated stack. Read supabase-staging.md and tests/integration/supabase-runtime.json. Run --execute-isolated only on that disposable environment, never hosted. Existing AWS free-plan use requires verifying plan/credits, time-bound automatic stop and cleanup, then verifying stopped. Do not create paid resources.

## Checkpoint and handoff

Keep feature work separate from release. Stage explicit files only; verify git diff --cached and status. Record source SHA, tests and blockers. Commit/push the approved feature branch without unnecessary CI; don't merge main or publish without separate approval. If a new AI receives the task, it reads AGENTS.md, CURRENT_STATUS.md, ARCHITECTURE.md and the issue first. Update current status and feature docs after each meaningful checkpoint. Historical test evidence is immutable evidence of that version.

## Release

Exact application source and test checkpoint, migration mapping, owner approval, current backup or explicitly scoped waiver, reviewed rollback, and live verification are separate gates. Verify hosted migration history before applying a new reviewed migration; never reapply a file by filename alone. Keep old Worker version and additive DB compatibility. Do not represent rollback as a DB backup. Report actual signed-out and owner acceptance separately.

## Files and storage

Tracked tests and SQL migrations are source. Generated outputs belong outside the checkout: C:\dev\Catalogue-Studio\02-QA-Evidence\<dated-run> for screenshots/logs; 04-Release-Artifacts for release evidence; 05-Cleanup-Candidates for reviewable generated artifacts. Preserve unique local changes, pinned tools, only offline dependency copy, private backups and rollback evidence. Remove only verified disposable outputs or exact redundant copies with a retained restore path. Keep the cleanup inventory and journal current. Never create miscellaneous catalogue folders directly under C:\dev.
