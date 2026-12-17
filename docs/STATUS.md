# Status

**Live:** Worker 30 (c7d74544-d2bf-4289-8563-846b3ba8ae5e), released 18 Dec 2026, 01:10 IST from `88d1377` (PRs #22 and #23); 100% traffic.
**Rollback:** Worker 29 (ba71d709-13b9-45f6-9c3a-45a4426a4143), code only. No database migration.
**Task list:** GitHub issue #14.
**Released source:** 88d1377 on GitHub main; later documentation-only commits do not change the deployed build. Dell primary checkout `C:\dev\Catalogue-Studio\catalogue-system`; old unsaved Dell work is in `C:\dev\Catalogue-Studio\backup-2026-12-12.zip`.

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

## Product sheet (live)
- Open Products → Product sheet for the whole library. Smart sheet remains the catalogue builder workflow.
- 40 sizes per page. Filter by department, category, catalogue, missing photos, readiness or edits. Search names, SKU, brand and size. Filters use saved values until save to prevent rows from jumping. Changing filters clears the selection.
- Edit inline. Enter / Shift+Enter move vertically, Alt+Left / Right between fields, Ctrl+S reviews the save. Paste one rate column into visible rows only. Click, drop or paste a photo on a row. Photos and rates target sizes. Names, categories and catalogues apply to the whole product.
- Select rows to bulk edit, duplicate or delete. Copies are private drafts with blank rates, SKU, photos and memberships. Bulk delete uses the existing whole-product archive and a separate review. Restore opens Archive and restore. No migration.
- Dell QA passed build/typecheck and 22 targeted tests (8 sheet and 14 regressions) with synthetic data. Checked 1366, 390 and 320 px and filter logic for 3,000 sizes. Release checks passed with 171 unit tests, a hosted build and 3 browser scenarios. Worker 24 was released on 13 Dec. Production HTML, core JS/CSS and ProductGrid JS/CSS matched the tested files by SHA-256. Anonymous workspace returned 401. Signed-in product count and physical phone check remain pending because the browser connection was unavailable.

## Product sheet controls (live)
- Drop one JPG, PNG or WebP anywhere in the target row. Check the green size highlight. Undo cancels a pending photo. Links and multi-file drops leave rows unchanged. Use Copy image then Ctrl+V for web images.
- Ctrl+K searches, Enter in search focuses the first result. Arrows move between cells and pages. F2 edits text or opens a dropdown. F8 advances to the next missing photo in filtered results. Alt+P picks a file, Ctrl+Enter adds a product, Ctrl+S reviews edits. F1 opens the shortcut guide.
- Department and catalogue labels use stable colours. Draft, Ready, Edited and missing photos retain text or icons. No changes to upload APIs, storage or pricing.
- Dell build/typecheck and 9 scoped tests passed with synthetic data. Includes a 42-size drop, undo, keyboard and save check, plus 1366, 390 and 320 px layouts. Release checks passed with 171 unit tests and a hosted build. The first keyboard test timed out waiting for the Product sheet button after sign-in. All four browser scenarios passed on an unchanged rerun. Worker 25 received 100% of traffic at release. On 14 Dec the live HTML, main JS/CSS and ProductGrid JS/CSS matched the tested build by SHA-256. Anonymous workspace access returned 401. The signed-in check was completed during the next release.

## Product workspace (Worker 26, 14 Dec 2026)
- PR #18 keeps the existing dependencies, private bucket, permissions and pricing rules.
- Products shows collection membership and brand-aware issue counts. Use More for imports, photos, catalogue review and advanced tools. Select products to see bulk actions.
- In New product, Enter after the name moves to Size. Collections apply to all sizes. In More > Review catalogue choose a check, search and review the affected size.
- Dashboard, Rates, Customers and Send use the updated controls. Send describes whether approved selling rates are included.
- Dell hosted build and typecheck passed. 26 scoped unit tests and 34 browser scenarios passed across runs with synthetic data. An initial Chromium navigation timeout passed in isolation. The dashboard layout was corrected and retested. Checked 320 to 1500 px, keyboard, accessibility, photo drop, bulk actions and a 10,000-product fixture.
- Release checks passed on Dell with a clean install, 176 tests, hosted build and three focused browser scenarios. Worker 26 served 100% of traffic at release. Live HTML and six JS/CSS assets matched the build by SHA-256. Anonymous workspace access returned 401.

## Size photos in Edit product (Worker 26)
- One size panel switches by variant ID. Drop, Browse photo and cropping stage a local preview. Esc collapses the active panel first. Keep Editing preserves previews. Discard releases them. Save Draft saves edited sizes as Draft, leaving untouched sizes alone.
- Save checks the form, uploads pending JPEGs and writes through the existing owner and revision checks. Retry reuses verified uploads. A lost upload response triggers a private read and SHA-256 check. The editor never deletes stored photos.
- Failed upload receipts and dry-run safeguards are documented in [Size photo cleanup](SIZE-PHOTO-CLEANUP.md). Live inventory and removal were not run. No new dependencies or migration.
- Dell hosted build, 46 scoped unit and security checks, and 9 browser scenarios passed across runs. At 1366 and 390 px, four same-filename images stayed separate through discard, forced upload and record failures, retry and reopen. A lost upload response also recovered without another Storage write.
- Signed-in Chrome loaded the released bundle. The product count matched before and after the release check. Repeated size selection and switching kept one photo panel. Escape hid it and kept the editor open. Cancel returned to Products without saving. No production data edits, photo cleanup or catalogue publication.

## Buyer sharing and quotation export (Worker 27)

- Products and Rates offer Share for Ready sizes with a buyer photo. Product cards support product only, approved rates and multiple sizes. Send groups content, options and review, with prepared link actions at the top.
- Buyer catalogues show the selected size's photo, support search and editable enquiries, and use approved business details. Previously prepared customer snapshots keep their saved details. Confirmed quotations support A4 print and PDF.
- Dell clean install, hosted build, 176 automated tests and 18 focused browser checks passed with synthetic data. The broader browser run had 16 failures that also reproduced on the original main. Native phone sharing, WhatsApp handoff and physical print remain device checks.
- Live files matched the tested build. Anonymous workspace access returned 401, and the guest page returned 200. Signed-in Products showed 60 of 60 products. Rates displayed Share and Send showed all three steps. Buyer preview opened without preparing a new link.
- [Buyer image delivery](BUYER-MEDIA.md) records the protected larger-image evaluation. The release uses the existing approved thumbnails.

## Workspace navigation and guided size photos (Worker 28)
- PR #20: Recent Products, safer Back navigation, grouped product sheet, desktop editing and guided size photos. Existing data, dependencies, migrations and customer messaging are unchanged.
- Dell clean install, typecheck/hosted build and 177/177 unit tests passed. Six focused Chromium tests passed with synthetic data, covering 320, 390, 768 and 1366 px, Recent layout/focus, navigation, unsaved edits and size photo switching.
- Cloudflare production deployment confirmed at 100%. Live HTML returned 200; all four HTML-referenced JS/CSS assets matched the tested build by SHA-256. Anonymous workspace returned 401.
- Pending: signed-in live workspace/product count and physical phone Back/camera/native sharing/WhatsApp/print checks. The browser connection was unavailable. No live customer data was edited.
- Build warning: some minified JavaScript chunks exceed 500 kB. No build failure. Track optimization separately if needed.

## Security dependency release (Worker 29, 17 Dec 2026)
- Branch fix/security-dependencies-20261217, based on 07b0de5. Vite 8.4.4 and Wrangler 4.175.0 replace the vulnerable development toolchain; no application runtime dependency or database change.
- All 35 open Dependabot alert ranges checked against the candidate lockfile; none matched. Clean install and both full and production-only npm audits reported zero known vulnerabilities.
- Dell: 177/177 unit tests, hosted build/typecheck, 14/14 focused browser and packaged Worker checks, configured local dev smoke (root 200, anonymous workspace 401), and Wrangler production dry-run passed.
- Miniflare 5 compatibility required the supported v4 options converter in the browser and real database test harnesses. Initial browser failures resolved; real database integration suite not rerun (test harness syntax checked).
- Local dev without synthetic bindings returned 503 for the protected API as expected for missing configuration; configured retry passed. npm reported deprecated transitive node-domexception. No production changes or alert dismissals.
- Owner approved PR #21 merge and deployment. GitHub merged 0bce8b8 as 4b164c0; Dell main synchronized and the merged tree matched the tested candidate.
- Final main clean install, 177/177 unit tests, hosted build/typecheck, 14/14 focused Chromium/packaged Worker checks and full/production npm audits passed. GitHub CodeQL passed (CodeRabbit skipped). Actual Dependabot API: 0 open, all 35 original alert IDs fixed, not dismissed.
- Cloudflare confirmed Worker 29 at 100% traffic; root HTTP 200, four HTML-referenced JS/CSS SHA-256 hashes match the Dell build, anonymous workspace HTTP 401. No production data writes or database changes.
- Existing signed-in app tab showed Products/Recent without a load error, but its bundle version was not verifiable without a refresh; signed-in Worker 29 product-count smoke and physical device checks remain pending. Full real Supabase integration suite was not rerun. npm emitted a transitive deprecation/install-script approval warning and the bundler emitted nonfatal module-directive warnings; tested build and runtime passed.

## UI and live application review (17 Dec 2026; candidate)
- Baseline GitHub main 7eb4a1b / Worker 29. Live root, buyer, share and OCR worker returned 200; session and workspace returned 401 without authentication; all four HTML-referenced assets matched the Dell build by SHA-256.
- Dell synthetic Chromium: 27/27 tests across 14 files passed, covering product entry/editing, sheet, pricing, customers, catalogue builder, buyer, quotations, dashboard, onboarding, dialogs and automated accessibility. Captured 16 baseline screenshots at 390 and 1366 pixels and reviewed representative screens; no horizontal overflow or browser exceptions in those states.
- Candidate: shorten expiry label to Expires in; align Send selects; enlarge desktop resize corner from 20 to 24 CSS pixels. Mobile Send form measured 19 px shorter at 320 and 390. Existing touch targets and all product status filters retained.
- Hosted build/typecheck and six focused Chromium checks passed after the changes, including new alignment and resize assertions, existing keyboard/drag, touch layouts and axe checks. Evidence: C:/dev/Catalogue-Studio/02-QA-Evidence/20261217-ui-review-worker29 (synthetic data only).
- Pending: refreshed signed-in production smoke and native phone camera/Back/share/WhatsApp/physical print; browser extension access was unavailable from this chat. Product toolbar density and clearer view-switch labels remain optional follow-up; no broad redesign or production deployment.

## Products Workbench and Send polish (Worker 30, 18 Dec 2026)
- PRs #22 and #23 were merged and released together. Send shows `Expires in`, with aligned selectors, and the desktop resize corner is 24 CSS pixels. The wide desktop editor keeps a searchable product list beside the form. It inherits the Products search scope and opens the matched brand or size when switching.
- The phone editor stays full screen and adds Back to Products and a shortcut that focuses the selected size’s selling rate. Category and collections remain visible. Size, photo, brand and selling rate use the existing controls. A size photo has its own target and supports paste. Shared product photos are in a dedicated section.
- New product opens the existing Fast Entry form. Product switching and Back reuse the existing keep, discard and draft-save decisions. Product sheet, sharing, database and owner permissions use their existing paths.
- Dell hosted build, typecheck, 177 unit tests and 23 synthetic browser scenarios passed. The merged tree and the tested candidate match. Signed-in production loaded 60 products and 215 sizes before and after the release. Workbench, Back to Products and the Send expiry label were checked without saving changes.
- Cloudflare deployment `cbbe036d-bf40-4e6a-80f8-829aa1608dd9` serves 100%. The live HTML and all four referenced assets match the Dell build by SHA-256. Buyer and Share returned HTTP 200. Anonymous session and workspace requests returned 401. Physical phone checks remain pending.
