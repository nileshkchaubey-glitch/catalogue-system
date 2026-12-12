# Catalogue Studio — rules for any AI or developer

Read this file, then `docs/STATUS.md`. Use `docs/ARCHITECTURE.md` to find code. Open issue #14 is the only task list.

## What this is
Private catalogue app for XL Traders (Surat): products with brand/size variants, photos, rates, customers, quotations and buyer links shared on WhatsApp. One owner, mostly on a phone.

## How to work (lean mode)
1. Start from `main` (it is the live code). Make a short branch per change.
2. Make one small change at a time. Reuse existing code paths; do not add a second editor, validator or storage.
3. Test only what you changed: `npm run typecheck`, the related `tests/*.test.mjs`, and one quick browser check for UI. Run the full `npm test` once before a release.
4. Write short updates. Update `docs/STATUS.md` when something ships.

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
