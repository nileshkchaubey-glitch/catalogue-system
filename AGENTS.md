# Catalogue Studio — rules for any AI or developer

Read this file, then `docs/STATUS.md`. Use `docs/ARCHITECTURE.md` to find code. Open issue #14 is the only task list.

## What this is
Private catalogue app for XL Traders (Surat): products with brand/size variants, photos, rates, customers, quotations and buyer links shared on WhatsApp. One owner, mostly on a phone.

## How to work (lean mode)
1. Verify current GitHub main, the deployed version in docs/STATUS.md, local changes and concurrent work before editing. Continue from the latest verified checkpoint; use a short branch for code changes.
2. Complete the scoped task independently: inspect requirements, implement, test, fix regressions, review UX/security and preserve existing functionality. Reuse existing code paths; do not add a second editor, validator or storage.
3. Test changed areas with npm run typecheck, related tests and a browser check for UI. Before release run the full npm test and hosted build. Use synthetic data, prefer Dell and avoid redundant CI or paid services. Check mobile, keyboard and accessibility where relevant.
4. Maintain concise Completed/In Progress/Pending/Blocked checkpoints. Commit verified work, synchronize safe local changes, update docs/STATUS.md and issue #14, and report exact tested/released commits and blockers. Never claim unverified completion.
5. Inspect temporary/generated artifacts after work; remove only verified disposable files. Preserve unique changes, recovery artifacts, credentials, useful caches and unrelated files. Stop any AWS resources started for the task.
6. Keep code modular (prefer modules under 400 lines) and active docs concise (prefer under 200 lines). Use existing docs and issue #14 rather than duplicating notes. No additional spending without approval.

## Ask the owner first for
Deleting data, database migrations, live release, merging to `main`, new paid services or new dependencies, anything sent to customers.

## Never
- Invent rates, packing, brand or photos. Blank means unknown.
- Mark sizes Ready automatically.
- Put purchase cost, private notes or private photos into buyer links, PDFs or feeds.
- Write to the database directly. Save through the app/API (a direct insert once broke workspace loading).
- Commit secrets, customer data, real prices or real photos. Tests use synthetic data.
- Edit an applied file in `supabase/migrations/`. Add a new migration instead.

## Style
App text, code and docs in simple English. Talk to the owner in short Hinglish.
