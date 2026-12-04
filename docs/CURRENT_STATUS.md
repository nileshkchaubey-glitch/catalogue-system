# Current project status

Last verified: 2026-12-04 IST. This is the entry point for resuming work, not a release approval.

## Release versus development

| Item | Verified state |
| --- | --- |
| Repository | nileshkchaubey-glitch/catalogue-system; private |
| Live application | https://catalogue-studio.nileshk-chaubey.workers.dev/ |
| Live Worker | Version 12, bad06fdd-9f62-4f93-a260-781bb512e7c1; deployment 497d665a-d2fb-44fe-a0ff-293adf92b9ed, 100% traffic |
| Released application source | 4927a344c48d9b8d32783bf4f36b8d818e5b40af |
| Exact real isolated QA checkpoint | 4927a344c48d9b8d32783bf4f36b8d818e5b40af |
| Release documentation branch | feat/test-catalogue-handoff; see exact current Git HEAD; pre-release evidence 70c86d7 |
| Main | 264eb1763c49d9b6f41d4cc24911e2296de6b5f9; do not equate main with live |
| Current local feature branch | feat/ai-exchange-guidance, based on documentation checkpoint b33e1c0. Tested application source a3cdc4f03f950c2670f1dbb55f78822ff04acdb3; development only, not deployed. Inspect actual HEAD and git status before work. Worker 12 remains at the released application source above. Actual owner contact acceptance remains pending. |
| Dell daily checkout | C:\dev\Catalogue-Studio\Development |
| Database | Supabase relational workspace; 11 hosted migration history entries (10 tracked SQL source migrations for the released local stack, plus historical foundation mapping). Hosted 20261204081038 catalogue_test_handoff maps to tracked 20261203193516_catalogue_test_handoff.sql (blob 292ea05e71a9b3bb3f3b3d176029384c86246e83). Compare migration names and verified source mapping, not counts or timestamps alone. |

Last deployed QA: 145/145 unit tests, three focused browser checks, ten tracked local migrations, real owner/auth/media/record/AI and TEST acceptance, 17 live asset hashes and seven protected signed-out endpoints. Owner reported checking the live mobile app; detailed PC/mobile acceptance still pending. For Worker 12 production fresh backup and restore rehearsal were explicitly waived by the owner because current data is test data; Worker rollback is not data recovery. Do not carry that waiver into later releases automatically. Evidence: [release checkpoint](issue8-9-entry-checkpoint.md), [release plan](consolidated-release-plan.md).

## Work already delivered

The live release includes advanced workspace/dashboard, product board, quick edit, gallery, brand and actual sizes, packing quantities, per-size photos, private notes, customer archive/quotation history protection, bulk selection, draft navigation, structured AI Exchange with review/audit/replay/reversal, and Ready-gated buyer preview. Do not redevelop these.

## Active work and next actions

- [Issue #10](https://github.com/nileshkchaubey-glitch/catalogue-system/issues/10): designated TEST link and WhatsApp handoff is released in Worker 12. Fixed synthetic guest content, explicit contact selection/consent, 15-minute expiry, revoke and launch request (not delivery). New migration 20261203193516_catalogue_test_handoff.sql. Codex initially reported build, 19/19 focused tests, 142/144 full units and browser spawn EPERM. Independent Dell QA on the consolidated working tree subsequently passed strict TypeScript (including unused locals/parameters), 144/144 full units, hosted build, and 3/3 focused desktop/mobile browser cases (original simulation, designated TEST link and dashboard). The prior subprocess failures did not recur. Exact 64b0722 real isolated acceptance passed all ten migrations and real desktop/mobile tests; AWS instances stopped. Independent review completed: no SQL authorization bypass found, but two P1 blockers (international destination and stale asynchronous launch) and one P2 stale-link recovery issue blocked that earlier source; all three have since been corrected and verified as below. No actual WhatsApp message or owner-designated TEST link has been sent. [Feature report](test-catalogue-handoff.md).
- The three review corrections were implemented on base `d14120e29703ac264f874f4b4e04d0084180a163`. Owners explicitly confirm the masked international destination and country calling code. SQL checks the exact destination against the current consented contact and binds handoff to the prepared revision. The browser discards stale launch responses and reloads authoritative status on handoff or revoke 404. Only the pending TEST migration changed.
- Revised local QA on Node 24.16.0 passed 4/4 targeted units and strict TypeScript. The hosted build passed with a process-local workaround for Vite’s `net use` `spawn EPERM`. Both targeted browser cases stopped before UI interaction at Miniflare’s `workerd` launch with `spawn EPERM` (`errno -4048`). The pinned Supabase check reported Linux amd64, pinned CLI and Docker unavailable. Those sandbox limitations were superseded by the independent Dell and AWS runs below. See the [feature report](test-catalogue-handoff.md#review-corrections-on-d14120e-2026-12-04-ist).
- Independent Dell QA: hosted build PASS without workaround, 145/145 full units PASS and 3/3 targeted browser cases PASS (initial cross-owner fixture revision corrected; assertions retained). Exact revised candidate 4927a344c48d9b8d32783bf4f36b8d818e5b40af passed all ten source migrations and real Auth, SQL-backed TEST recipient checks and desktop/mobile acceptance (SSM 1fb1d232-b83e-4390-8f84-c18607c3a79c, exit 0). Disposable cleanup PASS; both AWS instances stopped. Coordinator scoped review confirms the three prior corrections; no additional exhaustive audit or separate advisor run claimed. All technical release gates completed with owner approval and scoped fresh backup waiver; migration and Worker 12 are live. Actual owner test-contact acceptance remains pending; no actual WhatsApp sends. See the live release record in the feature report.
- [Issue #9](https://github.com/nileshkchaubey-glitch/catalogue-system/issues/9): provider-independent manual AI Exchange is live. Development branch adds Copy AI instructions with the reviewed context and manual copy fallback, source a3cdc4f03f950c2670f1dbb55f78822ff04acdb3. Dell Node 24.16.0: focused units 8/8, full units 146/146, strict typecheck, hosted build and 2/2 focused browser cases (desktop and 390px mobile) PASS. Browser clipboard was intercepted; no actual ChatGPT transmission or real supplier extraction tested. No database/server changes, hosted changes, or external AI provider. Next: run a read-only real supplier PDF/website extraction and validate its JSON against a disposable workspace before any owner-reviewed real import. See [AI Exchange](ai-exchange.md#guided-instructions--2026-12-04). Direct ChatGPT adapter remains feasibility only.
- [Issue #8](https://github.com/nileshkchaubey-glitch/catalogue-system/issues/8): primary product-entry and workspace improvements are delivered in the current release. Continue only evidence-based feedback and outstanding practical acceptance; do not reopen completed scope blindly.

GitHub issues #8, #9 and #10 remain open as verified today. No claim that all acceptance items are complete.

## Current maintenance and handoff

The Dell project is consolidated under C:\dev\Catalogue-Studio. Use Development for daily work, Repository for shared Git metadata, 06-Archived-Worktrees for older checkpoints. QA outputs and cleanup candidates are outside the checkout. Preserve source test cases and unique local changes.

Update this file after a material change: exact committed source, live deployment only when verified, test evidence, remaining blockers, and one next action. Do not copy older test results onto newer application code without checking the diff.

Maintenance 2026-12-04 IST: corrected stale R2/public-repository instructions, introduced current status/architecture/workflow/documentation index, removed one compiler-confirmed unused icon import and enabled noUnusedLocals/noUnusedParameters. No broad runtime refactor or deletion of actual tests. Three archived dependency trees were byte-identical; two redundant copies (14,276 files, 548,167,060 logical bytes) removed, one exact offline copy retained with a restoration journal. No production changes. Older unique changes, dependency versions, logs, migrations and rollback artifacts are retained.
