# Current project status

## Release 2026-12-12 — Worker 20 (fixes 1–16 except 12)

- Live: catalogue-studio version 7e734a4d-ae0e-40ae-8df3-47bf0e25383d at 100%, from feat/qr-code 9529e5e (stack of batches A–E + QR), owner approved in chat. Rollback: Worker 19 6b3c1de8-a03d-4281-a095-1bf0e39a3e5d.
- Built on Dell with npm ci + build:hosted (worktree C:\Users\Nilesh\.codex\worktrees\xl-traders-daily-workspace\catalogue-system, local branch release/worker-20). Artifacts: 04-Release-Artifacts/fixes-1-16-9529e5e.
- Pre-release data check: live workspace (48 products / 188 sizes) has no values that fail the new validators. 3 older Ready sizes now show under Needs review (rate pending).
- Signed-in live smoke: workspace loads, Complete products (48), Needs review (3) chip, Send photos on, rates option, contact setting, test tools hidden. Not checked: physical phone.
- On hold by owner: fix 12 (90-day / no-expiry links, needs Supabase migration).


## Fixes 1–16 (12 Dec 2026) — branches stacked on feat/complete-mode, not deployed

- feat/batch-a-entry 71dc2ae: shared units (+Kg/Litre/Can), packing line, Clean size text tool, Lid/MOQ/Stock fields, legacy categories hidden, No changes pill, loading screen.
- feat/batch-b-ready f1a65b3: Ready gate with Ask for quote and Needs review queue, Match photos by name, photo types (AI samples never reach buyers).
- feat/batch-c-import cdd29e9: Google Sheets / CSV import with review (new/skipped/blocked/check), Copy for Google Sheets, Download CSV.
- feat/batch-d-send 58b3d1f: photos on by default, approved selling rates option, test tools behind Help switch, clickable size counters.
- feat/batch-e-buyer: product cards with size chips, category tabs, quantity enquiry (copy + WhatsApp to owner number), contact footer, A4 print/PDF (2 per row, page numbers). Buyer page contact setting on Send.
- Pending owner decision: fix 11 QR (needs qrcode-generator 1.4.4 dependency), fix 12 90-day/no-expiry links (needs Supabase migration: days list and nullable or far expiry).
- Checks: tsc clean; full unit suite 180/180 (Node 22); browser checks per batch at 1366/390 (buyer page also 320). Physical phone not checked. No migration, no deploy.


## Release 2026-12-12 — Worker 19 (complete mode + 3 fixes)

- Live: catalogue-studio version 6b3c1de8-a03d-4281-a095-1bf0e39a3e5d at 100%, deployed 2026-12-12 IST from feat/complete-mode 051aba5 (owner approved in chat). Rollback: Worker 18 f57ac9fd-edc1-43bb-8dbf-dc8c9fc83d4b.
- Changes: Dashboard "Complete products (N)" and work-queue "Complete one by one" open incomplete products in order (Skip/Stop bar); dialog first focus; typed price cleaning (Rs/INR/rupee sign, /-, clear thousands commas); below-cost soft warning.
- Checks: tsc clean; full unit suite 166/166 (Node 22); browser flow on synthetic fixture at 1366/390 px; build:hosted on Dell; signed-in live smoke: workspace loads (28 products), Complete products (27) visible, no load error. Not checked: physical phone.
- Note: plain `wrangler deploy` with repo wrangler.json targets xl-catalog-studio-preview; production uses the release-artifact config (04-Release-Artifacts/complete-mode-051aba5/wrangler.json) with versions upload + versions deploy.


Last verified: 2026-12-08 IST. This is the current checkpoint.

## Photo entry production release (2026-12-08 IST)

- The approved application commit `41ebb7546316884bfdbdbbdf3a540e590c90faa7` is live as Worker 18 at 100% traffic. Version `f57ac9fd-edc1-43bb-8dbf-dc8c9fc83d4b`, deployment `6b9fce15-f659-4a6a-88d3-9216596f8513`, active from 01:11 IST. The uploaded bundle matches SHA-256 `169ee90dd8d96be1638ebf585e9dc0dd75b880cbf59183ad4d6049f4496df02d`.
- Cloudflare readback matched all five bindings, the runtime configuration and the Worker handlers to the previous release. Worker 17 `3dbf5f0c-ff11-47ee-b781-5c6288495384` is available for rollback. Preview URLs remain disabled. The release required no migrations or production catalogue writes.
- Live smoke passed for the root and 16 assets, all seven signed-out protected API checks, the public share shell, invalid test-share rejection and invalid-login rejection. Using an existing signed-in Chrome session, Products loaded and Fast Entry displayed Department, Category, Product name, Paste image, Selling price, Add size and Save & Next. The blank form was closed without saving.
- The owner will review the physical-phone flow. Native image copying and authenticated hosted photo saving were not exercised. Local targeted acceptance used synthetic records. Release evidence is under `C:/dev/Catalogue-Studio/04-Release-Artifacts/category-photo-entry-41ebb75`. The [operator workflow](team-guide.md#enter-a-category-from-web-photos) describes the live entry process.

## Photo entry approval checkpoint (2026-12-08 IST)

- Owner approved the tested photo-entry candidate, application commit `41ebb7546316884bfdbdbbdf3a540e590c90faa7`. Dell's packaged Worker hash matches the recorded test artifact.
- Cloudflare confirms Worker 17 still serves all production traffic. Its live JavaScript hash matches the retained release. Worker 17 is the rollback version for the next rollout. Signed-out root and protected workspace checks returned 200 and 401 respectively.
- Production rollout is held for documented acceptance. Signed-in hosted and native clipboard checks remain pending. Dell reports no connected Android device for physical-phone acceptance.

## Photo entry layout refinement (2026-12-08 IST)

- Tested UI commit `41ebb7546316884bfdbdbbdf3a540e590c90faa7` on `feat/category-photo-entry`. Desktop places the prepared product photo beside product details and size entry. At 320px the single-size form shows the photo, pricing, Add size and Save & Next in its first viewport. The photo queue and per-size photo controls open on demand.
- The queue shows one shortcut per unfinished product. Use **Photo queue** for another product and **Shared photos** for another view of the current product. **Remove photo only** keeps typed details when removing a cover. The [operator guide](team-guide.md#enter-a-category-from-web-photos) reflects the updated controls.
- Dell Node 24.22.0 strict TypeScript and hosted-format build passed. Six focused Chromium scenarios passed on this commit, including clipboard entry, file drop and cover removal, reversible framing and cropping, keyboard disclosure and 320px gallery and collection entry. The preceding broader run passed 19 of 20 checks. The final size-photo disclosure fix resolved the failure and passed the affected file-drop case. Evidence is in `C:/dev/Catalogue-Studio/02-QA-Evidence/20261208-photo-entry-design`. Bundle SHA-256 `169ee90dd8d96be1638ebf585e9dc0dd75b880cbf59183ad4d6049f4496df02d`.
- The previous local photo workflow checkpoint is `cb9ed078751f44d046a34912db512bb6c8af78e9`. Signed-in hosted acceptance, native clipboard and physical-phone acceptance remain pending before owner release approval.

## Category-by-category photo entry candidate (2026-12-07 IST)

- Tested application commit `52cfc322489f35940acf350d7007a1ff1616e205` on `feat/category-photo-entry`. The parent `8a8d86cb92043c7d384ee2c3280af08850f74d9b` preserves the prior daily-workspace candidate and its verification docs.
- Products, Dashboard and the photo-entry forms accept pasted image files. The queue previews and frames the image before saving through existing private storage. File browsing, camera, file drop, shared covers and per-size photos use their existing paths.
- The category carries to the next new draft. Unfiltered Fast Entry remembers the last saved category in the current browser and account. Explicit category scope takes priority. Ready products in the same category provide up to three optional collection suggestions. Duplicate family names are checked across case and whitespace. Matching names in other categories prompt review and existing SKU validation remains active.
- The [operator workflow](team-guide.md#enter-a-category-from-web-photos) covers permitted sources, product-to-photo checks, saving drafts and owner approval before buyer sharing. Keep source URLs and rights evidence with sourcing records. Entry uses copied image files or local files.
- Dell Node 24.22.0 strict TypeScript, hosted-format Worker build, 8 focused unit checks and 20 focused Chromium scenarios passed. The browser run includes clipboard file and text events, clipboard read acceptance and denial, wrong format and oversize feedback, preview and upload, duplicate and category safeguards, 320/390px layouts, and Ready-only sharing. Desktop and 320px screenshots and test logs are under `C:/dev/Catalogue-Studio/02-QA-Evidence/20261207-category-photo-entry`. Hosted-format bundle SHA-256 `68cacf44e4be4b658f712616c7a3a168fe379e62c7b100130928a4e55088d06b`.
- Signed-in hosted acceptance, a physical-phone check and native browser Copy image acceptance remain open. Production release requires explicit owner approval. Live data and deployments were untouched during candidate verification.

## XL Traders daily workspace candidate (2026-12-07 IST)

- Separate branch `feat/xl-traders-daily-workspace` with tested application commit `5427126a1f851bea582cce4ce922b07f2e8226ae`. Products, Departments, and Collections use independent layouts, with quicker access to recent products, the builder, and buyer-ready collection counts. Mobile entry keeps daily fields in view and groups optional details.
- Strict TypeScript and hosted-format build passed. Focused Chromium covered desktop, mobile and a narrow collection viewport with synthetic records. See the [daily workspace checkpoint](xl-traders-daily-workspace-20261207.md) for scope and screenshots. Production still runs the previously approved release.

## Release and development

| Item | Verified state |
| --- | --- |
| Repository | nileshkchaubey-glitch/catalogue-system (private) |
| Live application | https://catalogue-studio.nileshk-chaubey.workers.dev/ |
| Live Worker | 18 at 100% traffic. Version f57ac9fd-edc1-43bb-8dbf-dc8c9fc83d4b, deployment 6b9fce15-f659-4a6a-88d3-9216596f8513. Immediate rollback is Worker 17. |
| Released source | 41ebb7546316884bfdbdbbdf3a540e590c90faa7 |
| Development source | `41ebb7546316884bfdbdbbdf3a540e590c90faa7` on `feat/category-photo-entry`. Focused local verification passed. |
| Dell daily checkout | C:\dev\Catalogue-Studio\Development |
| Database | Existing Supabase relational workspace. Hosted migration 20261204151627 customer_share_consent_lifecycle maps to tracked 20261204114441_customer_share_consent_lifecycle.sql. Previous TEST mapping: hosted 20261204081038 to tracked 20261203193516_catalogue_test_handoff.sql. Compare names and verified source mapping, not timestamps alone. |
| Release | Approved and deployed. Owner physical-phone review is pending. |

## Final Premium UI release candidate (2026-12-06 IST)

- Existing editable forms use desktop presets, Expand and Restore, edge/corner dragging, and keyboard resizing. Touch workspaces fill the visible viewport. Reversible photo intake, explicit drop targets, adjacent shared and size images, upload status, and recovery reuse existing owner-scoped media and validation.
- Exact application bundle passed strict TypeScript, hosted-format build, 159/159 unit and 76/76 packaged browser checks on Node 24.22.3 and Chromium 149. The browser run includes desktop and touch accessibility, Ready-only sharing, owner isolation, quotes, imports, and synthetic catalogues up to 10,000 products.
- The running reference and candidate were captured for 60 screens and states at 1366 × 900, 390 × 844 and 320 × 700. The final survey reached all 180 states and measured no horizontal page or dialog overflow. Additional resize evidence covers the 655 × 510 viewport, saved preferences, long names, focus, sticky actions and nested Escape. See the [acceptance matrix](premium-ui-acceptance-20261206.md) and the companion screenshot comparison.
- Hosted bundle is 3,764,332 bytes with SHA-256 `56ecb61af21719b5627e1e5be91241712599b016abca25941f37b4e2f92f01fa`. Dell was offline, so the exact baseline tree and candidate were tested in an isolated environment with synthetic records. Physical Android and hosted acceptance remain pending. The Cloudflare deployment was verified at version 14. No new dependencies, migrations, CI run, paid service or deployment for this candidate.

## Manual photo adjustment (2026-12-06 IST)

- Optional Edit opens a larger photo preview with left/right rotation, crop zoom, horizontal/vertical position, Reset, Cancel and Apply. Existing queued original framing and edited choice remain reversible before save, and adjustment settings persist across pause/resume. Camera and gallery still open the product form directly. The feature applies to newly prepared queued images, not arbitrary saved-library photos; no AI background removal or brightness correction. No mandatory extra step.
- Exact final source passed strict TypeScript, hosted-format build, 159/159 unit and 14/14 related browser checks on Dell. New scenario validates rendered rotation/crop, cancel, resume, original/edit switch and saved dimensions; 320px screenshot and automated accessibility spot check passed. Initial test fixture was changed to include visible margins so position adjustment could be measured. Evidence: 02-QA-Evidence/20261206-photo-adjust. Unrelated local synthetic launcher/fixture edits remain outside commits. No new dependencies or cost. Physical Android acceptance deferred to owner; hosted acceptance and production approval pending. No deployment or database change.

## Automatic photo framing (2026-12-06 IST)

- New camera/gallery photos in the resumable photo-first queue are centered on a white square without stretching. A bounded 256px sample detects near-white margins; ambiguous/full-bleed images retain full bounds, with conservative trimming limited to 25% per edge and a retained margin. A resized, uncropped alternative stays in the owner-scoped queue until save; Use original / Auto fit switches the selected photo without re-uploading the old content reference. Other queued photos have the same choice in Manage photos. Existing saved library images and standard non-queue uploads remain unchanged. This is heuristic framing, not AI segmentation or manual crop/rotate; review light-on-white subjects before saving. Original framing can be restored before save, not from the saved reference afterward. Additional local blobs consume more queue storage.
- Dell Node 24.16.0 strict TypeScript, hosted-format build and 159/159 unit tests passed after correcting the explicit .ts import required by the Node tests. 10/11 related browser scenarios passed initially; the new Auto Fit scenario initially failed when fetching a transient blob URL, then passed with decoded image inspection and again on the final build. Verified synthetic white-margin crop, square output, original restore, resume, bulk queue, collection intake, size photo recovery and duplicate protection. 390px running screenshot inspected (02-QA-Evidence/20261206-auto-fit). Physical Android and varied real product-photo testing, broader premium visual acceptance, hosted acceptance and deployment pending. No new dependencies, paid services, database/API changes or deployment.

## Rates and Send usability (2026-12-06 IST)

- Owner screenshot review: use plain English, meaningful icons with concise labels, clear price/status hierarchy, and no duplicate instructional text. Rates uses compact mobile rows, full names and size/SKU context, explicit scope, and Cost / Sell rate / MRP labels. Send uses short access messages, Ready/draft counts, full collection name and Preview / Prepare link controls. Existing Ready-only buyer eligibility, photo opt-in, quote/customer rules, and private price exclusions remain.
- Strict TypeScript and hosted-format build passed; 159/159 unit tests. New visual/workflow scenario passed at 320px, 390px and desktop (including rate-free buyer preview and saved links). Thirteen related browser scenarios initially 12/13 passed; outdated quotation copy assertion was corrected to match the shorter warning and the one failing scenario passed on targeted rerun. At 320px, share actions bottom 630px vs navigation top 641px; 44px targets; 390px bottom 563px vs nav top 785px. Actual screenshots inspected, evidence 02-QA-Evidence/20261206-simple-rates-send. Physical Android and hosted acceptance pending. No new dependencies, database/API changes or deployment. Preserve unrelated local launcher edits.

## Owner quality-gate candidate (2026-12-06 IST)

- Collection Builder accepts camera, gallery and private photo-library intake through the existing Fast Product Entry form. Product drafts are added to the current selection while the collection name, filters and order stay open. Collection membership saves separately. Ready-only buyer preview and existing consent and pricing boundaries apply.
- Cleaned up collection covers, the 320px sticky action row, desktop preview alignment and Send selection feedback. Matched intake controls and spacing to rendered references at 320px, 390px and 1366px. Reviewed 21 running-app captures on the final bundle.
- Dell Node 24.22.0 strict TypeScript and hosted build passed. 159/159 unit checks, 30/30 focused browser checks before the last visual corrections, and 5/5 scoped collection checks on the final build. See [owner quality gate](owner-quality-gate-20261206.md) for the matrix, exact bundle hash and Dell screenshot index. Physical Android and hosted acceptance remain pending. Production requires owner approval.

## Mobile product and collection workspace polish (2026-12-06 IST)

- Full-screen phone layout and sticky save actions for normal Fast Entry, Edit Product and Collection Builder. Product editor provides in-page Basic info, Variants and Photos & more shortcuts with focus movement; all fields remain mounted in their original form. Horizontal size picker, compact pricing, collection library/selected/preview shortcuts and 44px icon actions preserve existing data, drag, ordering, Ready eligibility and share review contracts. Existing photo-first workflow remains separate and unchanged.
- Dell Node 24.16.0 strict TypeScript and hosted-format build PASS; 159/159 unit and 9/9 focused browser checks passed (brands, entry, collection drag/share/private drafts, gallery, packing, workspace accessibility on desktop and 390px touch). A final CSS-only no-wrap correction after visual inspection rebuilt and passed the targeted 390px entry check. Before/after synthetic screenshots reviewed; current evidence 02-QA-Evidence/20261206-mobile-workspace. Physical Android and hosted acceptance pending. No new packages, DB/API changes, AWS or deployment. Local launcher experiment remains uncommitted.

## Mobile photo-entry visual refinement (2026-12-06 IST)

- Owner-provided QuickSell screenshots guided a focused existing-app change, not a source clone or framework migration. Phone photo entry now uses a full-screen native dialog, a larger uncropped thumbnail, flat sections, compact camera/gallery controls, shorter guidance and sticky Save actions. The existing 390px synthetic screenshot shows category, brand, size, unit and all three price fields together before the footer. Fresh multi-photo batches offer one product with shared photos or separate products; grouping rejects existing assignments or other edited drafts. Existing queue, recovery and save confirmation remain.
- Strict TypeScript and hosted-format build passed on Dell Node 24.16.0; 159/159 unit tests and 6/6 photo-first browser scenarios passed, including the new two-choice grouping test, 320/390px touch emulation, desktop, accessibility spot checks, recovery and lost-response reconciliation. Before/after screenshots inspected; new evidence under 02-QA-Evidence/20261206-mobile-entry-polish. Physical Android and hosted acceptance remain pending. No unrelated forms redesigned, no new dependency, database or API change. Local synthetic launcher edits remain outside commits.

## Photo-first entry and form audit

- Products and Dashboard open the existing entry form directly from rear-camera capture or gallery selection. Mobile entry has sticky Save Draft and Save & Next, compact price fields, and shared and variant photo previews. The browser-local queue supports up to 24 unfinished photos, with assignment, skip, reorder, replacement, retry and recovery.
- Strict TypeScript and hosted-format build passed on Node 24.22.0. The unit suite passed 159/159. Five photo-entry scenarios and ten related browser checks passed across focused runs on the same application build. Coverage includes 320px and 390px touch emulation, automated accessibility checks and private upload through the packaged Worker with synthetic services.
- See [Photo entry and form usability audit](photo-entry-form-audit-20261205.md) for the full form inventory and capture evidence. Physical Android camera/gallery/keyboard checks remain pending. Production deployment requires owner approval.

## Business readiness candidate

- Excel round-trips existing identifiers and verified packing quantities, with a changed-row review for larger workbooks. Fast Entry paste supports SKU and both packing quantities. Rates can correct pending MRP and clear a selling rate after confirmation. Collection drafting from Products and Ready-filtered customer buying lists use the existing review and sharing flows.
- Dell Node 24.22.0 hosted-format build and strict TypeScript passed. The final build passed 159/159 unit tests, 60/60 browser checks, and an additional desktop and touch smoke of Customer Import and priced PNG Snapshot. Scaled evidence includes a 2,501-row Excel round-trip, 3,000-variant Rates and 10,000-product navigation.
- See [business readiness](business-readiness-20261205.md) for the audit and local QA. Existing local synthetic launcher work remains separate. Production and hosted or physical-device verification remain release steps. No AWS resources or paid services were used.

## Quiet Workspace and Rates candidate

- Products opens in List with search first, a Filters disclosure, and Cards and Board on the same data and selection scope. Compact mobile header and five-destination bottom navigation use the existing XL Traders identity. Setup tools and recent additions remain available beside the list on large screens and through More on smaller screens.
- Rates renders up to 30 matching variants at a time, with Pending rates, SKU search and explicit selection scope. Desktop aligns cost, rate and MRP. Mobile retains all three values and the existing rate, product and Snapshot actions. Rate entry, markup and their previews page through large scopes. Existing confirmations, pricing validation and revision-protected writes still apply.
- With 3,000 synthetic variants at baseline 3bce115, 3,000 rate rows produced 99,107 page elements. The candidate rendered 30 rows and 1,104 elements. Three-sample median activation changed from 1,740 ms to 31 ms at 1366 × 900 and from 1,777 ms to 47 ms at 390 × 844. The timing run preceded the final Products and setup guide presentation corrections. These are local Chromium fixture measurements, with mobile viewport emulation on the Dell.
- Node 24.22.0 strict TypeScript and hosted build passed. All 154 unit tests passed. The staged browser suite covered 59 checks, with final targeted retests for the applicable changes including desktop onboarding, packing, shared selection, variant summaries, Rates scale and desktop/touch axe. The setup guide overlap and accessible List/Cards names were corrected. For numeric fields in touch emulation the packing test now selects the field contents instead of sending a desktop shortcut. A final synthetic visual pass checked all five workspace destinations and Cards at 320, 390 and 1366 px, including Skip to content and horizontal overflow.
- Evidence is under 02-QA-Evidence/20261205-quiet-workspace on Dell. See DESIGN_SYSTEM.md for the scope and measurement method. Physical-phone and hosted acceptance remain pending. This is a UI-only development checkpoint. Production deployment requires owner approval.

## Entry field feedback

- Fast Entry and Edit Product required name/size fields and inline taxonomy creation begin neutral; missing values are revealed on blur or action. Invalid nonempty values remain visible. Save & Next resets feedback; domain validation and named confirmation remain unchanged.
- Node 24.16.0 strict TypeScript and hosted build PASS; 154/154 unit tests and 6/6 targeted browser checks PASS (entry, semantic colours, gallery, packing, names; desktop/touch). Browser fixture has unrelated local-only port changes; no production API, DB or auth change. Physical device and hosted acceptance pending. No new dependencies.
- Removed seven ignored, untracked historical dist directories (32,246,674 bytes); active build, dependencies, source worktrees and rollback artifacts retained. Existing synthetic login experiment remains uncommitted by owner direction.

## P0 product-entry safety

- Plain Enter no longer submits either product editor. Explicit Save, Save Draft, Save & Next and keyboard shortcuts require a product-named confirmation. Cancel retains inputs; confirmation occurs before disabling inputs, preserving native keyboard focus. Ref guard prevents duplicate saves.
- Dashboard and Products show up to 10 additions in reverse saved family order with direct Edit. This is saved order, not a creation timestamp; older products have no reliable creation timestamp. Successful entry toast identifies the product and offers Open saved product. Restore/import messages retain their original wording.
- Archive review is not dirty before a write; Escape/Cancel no longer requires discarding nonexistent edits. Archive still uses explicit review/action and revision-protected save.
- Node 24.16.0 on Dell: 154/154 units on preceding candidate; strict TypeScript and hosted build on final corrected source PASS. Extended regression first run 29/31 pass, 2 failures: legacy optional-draft-rate expectation and archive cancellation. Both addressed; final focused rerun 9/9 PASS, including onboarding/customer sharing, semantic states, archive/restore and scale. Earlier focused keyboard run 3/3 PASS (desktop and mobile) and broader run covered images, packing, name, pricing, recovery, product board and preview. Do not represent the combined runs as one exact-source 31/31 run. No new DB/auth/server contract change. See issue #8 for scope.
- Synthetic 10,000 products search 46 ms and board 79 ms in final local packaged Worker fixture; not hosted or full real-stack latency.
- Final targeted desktop onboarding PASS after enabling pointer events on the saved-product toast button. Verified opening the saved item immediately and from latest additions after browser reload. Owner approved release; Worker 14 deployed and live smoke PASS. Owner practical acceptance remains optional; no live data writes, migrations or customer sends.

## Current owner policy

All current catalogue records are confirmed test data (renewed 2026-12-04, issue #8 comment 7417855341). Avoid repeated backup/restore rehearsals and unnecessary preservation work for synthetic records. Preserve source, essential rollback, permission/integrity checks, existing recovery and private data boundaries. No arbitrary live record deletion. Reassess before real business data is introduced. Routine QA is assistant-owned; owner checks only selected practical workflows.

## Next work

1. Record the owner’s physical-phone review of live photo entry and any follow-up from native image copying.
2. Issue #8: record owner review against the [acceptance matrix](premium-ui-acceptance-20261206.md). Configurable branding and general custom-form design remain separate feature work.
3. Issue #11: customer-specific catalogue, buying list, quoted-product history, recipient-reviewed WhatsApp handoff and consent lifecycle are live since Worker 13. Remaining named lists, verified purchase evidence, follow-up and larger full-stack benchmark; do not conflate quotation with purchase.
4. Issue #9: manual AI Exchange is live, supplier extraction and review of actual source evidence next after core UX. Issue #12: zero-cost catalogue export/AI automation feasibility. Issue #10: designated TEST handoff live; no actual WhatsApp delivery asserted. All these issues remain open.

## Verified release evidence

- Worker 14, approved 2026-12-05: final 154/154 units, strict TypeScript, hosted build, targeted save/keyboard/recovery and corrected browser acceptance as recorded above. Worker artifact SHA256 100450ce1665d4013d40cbef47c55c5fa27383f6cd94840b5cd1c4a19b703530; 3,618,368 bytes. All 17 live asset hashes, 7 protected signed-out API checks, public test route and invalid-token rejection PASS. Inherited 5 bindings and unchanged hosted OCR assets; no database change. Worker 13 is immediate rollback. Dell artifact retained at 04-Release-Artifacts/product-entry-ff2f44b-verified; 67 temporary transfer chunks removed (1601476 logical bytes), worker.js and manifest retained. No AWS started or new paid resources.

- Worker 13 owner-approved release: 154 units, strict TS, hosted build, 7 focused synthetic browser checks and full real isolated SQL/Auth/API/desktop/mobile acceptance at cdc0906. All 11 tracked migrations passed on disposable stack; SSM cb63781b-9314-4ccc-abd7-71890587a57e. No broad role grants or browser sandbox disablement.
- Live migration preserved 62 records and 1 share record; no active legacy customer-bound links existed to retire. Production RLS/access checks passed. Worker 13 uploaded and deployed with inherited bindings and preserved OCR assets. Dell live smoke: exact 17 asset hashes and 7 signed-out protected endpoints pass; invalid public token returns 404. Previous Worker 12 remains rollback option (bad06fdd-9f62-4f93-a260-781bb512e7c1). Worker rollback is not database recovery.
- Older evidence and decisions remain in Git history: prior CURRENT_STATUS at 51fec260c1d50eef46ba352d343218622d7e4cc0; feature/release documents and issue comments. Do not treat historical pending instructions as current gates. See INDEX.md.

## QA and storage

Dell first, Node 24 LTS with matching lockfile. Keep one daily checkout and preserve unique work. QA evidence outside Git. AWS Linux reused Ubuntu x86_64, Docker, Node 24, Chrome, pinned Supabase CLI 2.111.0 (/opt/catalogue-qa/bin). Use pinned isolated driver only for relevant real-stack gates; normal-user browser adapter CATALOGUE_QA_BROWSER_USER=ubuntu only for administrative driver on Linux. No root-browser sandbox bypass or Docker-group escalation. AWS Linux and Windows last confirmed stopped after earlier cleanup. Earlier AWS cleanup recovered about 3.04 GB, 9.0 GiB free reported; recheck before future use. Preserve n8n, current dependency caches, tools and rollback artifacts. No AWS required for this UI-only increment.

Update this document at meaningful checkpoints. Keep concise; detailed scope and acceptance evidence belong in GitHub Issues and dated feature records.
