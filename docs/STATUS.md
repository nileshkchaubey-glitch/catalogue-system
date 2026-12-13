# Status

**Live:** Worker 23 (`5cbce8f8-697b-451e-a340-a0080fc2a615`), released 13 Dec 2026 from `b749912` (PR #15, same tree as merge `2119ca1`).
**Rollback:** Worker 22 (`609720ce-4921-4e0f-b2a0-2fa34cf6aa97`), code only. No database migration.
**Task list:** GitHub issue #14.
**Released code:** GitHub `main`. Dell primary checkout `C:\dev\Catalogue-Studio\catalogue-system`; old unsaved Dell work is in `C:\dev\Catalogue-Studio\backup-2026-12-12.zip`.

## Live features
- Sign-in, private Supabase data and photos, quotations with history.
- Product entry: Fast Entry, photo-first entry, brand/size variants, MRP, packing, lid, minimum order, stock, units incl. Kg/Litre/Can.
- Finishing data: Complete products mode, Ready checklist (photo, size, unit, rate or Ask for quote), Needs review queue, Match photos by name, photo types (AI samples never reach buyers), Clean size text.
- Import/export: Excel template, PDF/OCR, manual ChatGPT AI Exchange, Google Sheets / CSV with review, two-way Google Sheet bridge (docs/GOOGLE-SHEET.md).
- Phone Products header: New product, camera, gallery and More in one row.
- Sharing: collection and customer links with photos and optional approved rates; buyer page with product cards, size chips, WhatsApp enquiry, A4 PDF, QR code.

## On hold
- Fix 12: 90-day / no-expiry links (needs a Supabase migration).

## Removed on 12 Dec 2026
Optional AI provider extraction (AWS Bedrock, Gemini, OpenAI APIs) — never configured in production. Historical release reports and old CI workflows (still in Git history).

## Smart sheet (live)
- Cloudflare confirmed 100% traffic. Verified production HTML, JS, CSS, OCR worker and anonymous workspace denial (401). Browser connection unavailable for a signed-in live check.
- Open Catalogue builder or manage a collection, then choose Smart sheet. Private copies and unpublished collection drafts retain the classic flow.
- Select a category and default unit, add up to 50 photos, or type rows. Use descriptive filenames such as `Paper_Cup_250ml.jpg`. Read local English labels on unnamed rows if needed. Review suggestions. The app does not identify unlabelled objects.
- A unique library match with a missing photo stages a size photo. Existing photos are not replaced by batch matching. Resolve duplicates before saving. Identical new names and categories group sizes, and new products start in Draft.
- Enter advances fields. Ctrl+S opens review. Product edits affect all memberships. The optional extra catalogue selection adds whole products. Closing without saving discards staged edits after confirmation.
- Auto-add Ready includes current matches and adds newly eligible families on subsequent app saves. One category per catalogue. No automatic removals, messaging or changes to prepared links. A renamed/deleted category or collection invalidates the corresponding rule.
- Rules use existing owner settings and revision-checked writes. No schema migration. Source in `src/features/smart-sheet/` and `shared/catalogue-rules.mjs`.
- QA on Dell with synthetic data: build passed, 21 scoped checks passed including browser intake at 320, 390 and 1366 px, sheet editing at 390 and 1366 px, 50 generated images, OCR and grouped save. Release checks passed with 166 unit tests, hosted build and both Smart Sheet browser tests. Next check the signed-in workspace and product count on a physical device.
