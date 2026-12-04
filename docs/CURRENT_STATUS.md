# Current project status

Last verified: 2026-12-04 IST. This is the current checkpoint, not release approval.

## Release and development

| Item | Verified state |
| --- | --- |
| Repository | nileshkchaubey-glitch/catalogue-system (private) |
| Live application | https://catalogue-studio.nileshk-chaubey.workers.dev/ |
| Live Worker | 13, 0a83699d-ea65-4a4b-b420-45f5a79939e7; deployment 3288cccb-619c-4f96-b874-54db426fed2e; 100% traffic |
| Released source and real acceptance | cdc0906617877cf4529be98c1a393899ded11971 |
| Development source | ff2f44b93d69de1113ea1434e6f6e5be2f325e96, fix/product-entry-save-safety |
| Dell daily checkout | C:\dev\Catalogue-Studio\Development |
| Database | Existing Supabase relational workspace. Hosted migration 20261204151627 customer_share_consent_lifecycle maps to tracked 20261204114441_customer_share_consent_lifecycle.sql. Previous TEST mapping: hosted 20261204081038 to tracked 20261203193516_catalogue_test_handoff.sql. Compare names and verified source mapping, not timestamps alone. |
| Release gate | New P0 candidate not deployed; owner approval required. Main is not the source of truth for live release. |

## P0 product-entry safety

- Plain Enter no longer submits either product editor. Explicit Save, Save Draft, Save & Next and keyboard shortcuts require a product-named confirmation. Cancel retains inputs; confirmation occurs before disabling inputs, preserving native keyboard focus. Ref guard prevents duplicate saves.
- Dashboard and Products show up to 10 additions in reverse saved family order with direct Edit. This is saved order, not a creation timestamp; older products have no reliable creation timestamp. Successful entry toast identifies the product and offers Open saved product. Restore/import messages retain their original wording.
- Archive review is not dirty before a write; Escape/Cancel no longer requires discarding nonexistent edits. Archive still uses explicit review/action and revision-protected save.
- Node 24.16.0 on Dell: 154/154 units on preceding candidate; strict TypeScript and hosted build on final corrected source PASS. Extended regression first run 29/31 pass, 2 failures: legacy optional-draft-rate expectation and archive cancellation. Both addressed; final focused rerun 9/9 PASS, including onboarding/customer sharing, semantic states, archive/restore and scale. Earlier focused keyboard run 3/3 PASS (desktop and mobile) and broader run covered images, packing, name, pricing, recovery, product board and preview. Do not represent the combined runs as one exact-source 31/31 run. No new DB/auth/server contract change. See issue #8 for scope.
- Synthetic 10,000 products search 46 ms and board 79 ms in final local packaged Worker fixture; not hosted or full real-stack latency.
- Final targeted desktop onboarding PASS after enabling pointer events on the saved-product toast button. Verified opening the saved item immediately and from latest additions after browser reload. Owner acceptance and release review remain pending. No live writes, migrations, customer sends or deployment in this increment.

## Current owner policy

All current catalogue records are confirmed test data (renewed 2026-12-04, issue #8 comment 7417855341). Avoid repeated backup/restore rehearsals and unnecessary preservation work for synthetic records. Preserve source, essential rollback, permission/integrity checks, existing recovery and private data boundaries. No arbitrary live record deletion. Reassess before real business data is introduced. Routine QA is assistant-owned; owner checks only selected practical workflows.

## Next work

1. P0 release review and owner approval before live deployment; recent-product direct-open and reload verified.
2. Issue #8: application-wide UX redesign. Start shared tokens/components and navigation, then configurable app/business branding; cover all pages, dialogs and guest views. English only, compact accessible design, desktop/mobile/keyboard. Preserve existing logic, pricing and permissions. Owner design brief: issue #8 comment 7416835231.
3. Issue #11: customer-specific catalogue, buying list, quoted-product history, recipient-reviewed WhatsApp handoff and consent lifecycle are live in Worker 13. Remaining named lists, verified purchase evidence, follow-up and larger full-stack benchmark; do not conflate quotation with purchase.
4. Issue #9: manual AI Exchange is live, supplier extraction and review of actual source evidence next after core UX. Issue #12: zero-cost catalogue export/AI automation feasibility. Issue #10: designated TEST handoff live; no actual WhatsApp delivery asserted. All these issues remain open.

## Verified release evidence

- Worker 13 owner-approved release: 154 units, strict TS, hosted build, 7 focused synthetic browser checks and full real isolated SQL/Auth/API/desktop/mobile acceptance at cdc0906. All 11 tracked migrations passed on disposable stack; SSM cb63781b-9314-4ccc-abd7-71890587a57e. No broad role grants or browser sandbox disablement.
- Live migration preserved 62 records and 1 share record; no active legacy customer-bound links existed to retire. Production RLS/access checks passed. Worker 13 uploaded and deployed with inherited bindings and preserved OCR assets. Dell live smoke: exact 17 asset hashes and 7 signed-out protected endpoints pass; invalid public token returns 404. Previous Worker 12 remains rollback option (bad06fdd-9f62-4f93-a260-781bb512e7c1). Worker rollback is not database recovery.
- Older evidence and decisions remain in Git history: prior CURRENT_STATUS at 51fec260c1d50eef46ba352d343218622d7e4cc0; feature/release documents and issue comments. Do not treat historical pending instructions as current gates. See INDEX.md.

## QA and storage

Dell first, Node 24 LTS with matching lockfile. Keep one daily checkout and preserve unique work. QA evidence outside Git. AWS Linux reused Ubuntu x86_64, Docker, Node 24, Chrome, pinned Supabase CLI 2.111.0 (/opt/catalogue-qa/bin). Use pinned isolated driver only for relevant real-stack gates; normal-user browser adapter CATALOGUE_QA_BROWSER_USER=ubuntu only for administrative driver on Linux. No root-browser sandbox bypass or Docker-group escalation. AWS Linux and Windows last confirmed stopped after earlier cleanup. Earlier AWS cleanup recovered about 3.04 GB, 9.0 GiB free reported; recheck before future use. Preserve n8n, current dependency caches, tools and rollback artifacts. No AWS required for this UI-only increment.

Update this document at meaningful checkpoints. Keep concise; detailed scope and acceptance evidence belong in GitHub Issues and dated feature records.
