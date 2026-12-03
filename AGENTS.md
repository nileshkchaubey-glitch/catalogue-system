# Catalogue Studio — AI and engineering instructions

Read this file, [README.md](README.md), [current status](docs/CURRENT_STATUS.md), [architecture](docs/ARCHITECTURE.md), and [development workflow](docs/DEVELOPMENT_WORKFLOW.md) before making changes. Read the relevant GitHub issue and feature documentation, not the entire historical archive.

## Authority and scope

- XL Traders Catalogue Studio only. Do not rebuild the app, alter XL Billing Desktop, or mix other projects.
- Use the existing React/TypeScript, Worker, Supabase relational workspace. Production Supabase is the current data store; Sites/R2 is a historical migration source, not the live authority.
- The GitHub repository is private (verified 2026-12-04 IST). Never commit credentials, tokens, actual customer data, costs, private rates, production exports, catalogue media, or sensitive diagnostic logs. Use synthetic fixtures.
- Routine development, feature-branch commits and pushes are authorized. No paid services, unnecessary CI, main merge, hosted migration, deployment, customer messaging, or public release without separate owner approval.
- One daily checkout: on Dell, C:\dev\Catalogue-Studio\Development. Do not create new folders in C:\dev for ordinary features. Repository and archived worktrees preserve Git history and local changes.

## Workflow for any AI

1. Run git status --short --branch, git rev-parse HEAD, and verify the intended branch and current remote checkpoint. Check whether another developer or Codex is active. Preserve all existing changes.
2. Read CURRENT_STATUS and the relevant issue. Identify completed, pending, and deployed work separately. Use exact source evidence, not an old checkpoint as current truth.
3. Plan the smallest coherent change. Reuse existing shared validation and data flows. Keep app UI, code, and technical documentation in English. Keep unknown data unknown.
4. Use Node 24 LTS and pinned package-lock. Use cached dependencies when available; do not install or upgrade gratuitously. Run targeted tests, then typecheck, build, and relevant regression checks. For SQL/auth/storage changes, run the pinned isolated acceptance stack before release. Do not use production for synthetic tests.
5. Preserve owner/session checks, RLS, Worker-only write capability, CAS, immutable quote history, buyer projection, and private content-addressed media. No weakening tests or silently broadening access.
6. Record exact changed scope, source SHA, test results, blockers, and next action in docs/CURRENT_STATUS.md and the appropriate feature/checkpoint document. Mark untested and undeployed explicitly. Update current docs whenever a material checkpoint changes; retain dated historical evidence.
7. Stage only intended files; preserve unrelated uncommitted work. Never force clean/reset/prune or delete backups, source, migrations, actual tests, or unique changes. Stop at release gates.

## Quality and storage

TypeScript strict mode and unused-local/parameter checks are enforced. An unused import may be removed after verification; do not delete an exported API, migration, legacy recovery function, disabled provider, or test merely because a static search finds no caller. Confirm runtime/CLI/test entry points and contract compatibility first.

Generated screenshots, logs and browser evidence belong in dated folders under the project's 02-QA-Evidence outside the Git checkout. Cleanup candidates must be reviewed, with a reproducible dependency/build path and preserved release evidence. Never expose secrets or delete active dependencies.

See docs/INDEX.md for document ownership and docs/supabase-staging.md, docs/storage-migrations.md for isolated database procedures. Current status takes precedence over historical plans.
