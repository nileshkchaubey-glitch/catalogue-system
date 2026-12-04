# Current project status

Last verified: 2026-12-04 IST. This is the entry point for resuming work, not a release approval.

## Release versus development

| Item | Verified state |
| --- | --- |
| Repository | nileshkchaubey-glitch/catalogue-system; private |
| Live application | https://catalogue-studio.nileshk-chaubey.workers.dev/ |
| Live Worker | Version 11, 8b05368a-28bb-4209-b3f6-dbf9aeea01b4; last deployment b1f58f4c-e258-4074-8430-d0ae56872e7c, 100% traffic |
| Released application source | f034c9d1b53a408c262e249c7f96bc5d94c82f92 |
| Exact real isolated QA checkpoint | 9bf81fa91b0bc55e725c59ef99f5a9cbda618a7e |
| Release documentation branch | feat/issue8-9-entry at 206da6bcdb7dc7391d117f74312c800e0376386c |
| Main | 264eb1763c49d9b6f41d4cc24911e2296de6b5f9; do not equate main with live |
| Current local feature branch | feat/test-catalogue-handoff; based on release checkpoint above. Inspect actual HEAD and git status before work. Corrected candidate 4927a344c48d9b8d32783bf4f36b8d818e5b40af passed local and isolated real-stack QA. Release decision and actual owner contact acceptance remain pending. |
| Dell daily checkout | C:\dev\Catalogue-Studio\Development |
| Database | Supabase relational workspace; 10 hosted migration history entries (9 tracked SQL source migrations for the released local stack, plus historical foundation mapping). One additional TEST handoff migration belongs only to the feature candidate and is NOT applied. Compare migration names and verified source mapping, not counts or timestamps alone. |

Last deployed QA: 143/143 unit tests, four focused browser checks, nine tracked local migrations, real owner/auth/media/record/AI acceptance, 17 live assets and six signed-out endpoints. Owner reported checking the live mobile app; detailed PC/mobile acceptance still pending. Production fresh backup was waived explicitly for the test-data release only; Worker rollback is not data recovery. Do not carry that waiver into later releases automatically. Evidence: [release checkpoint](issue8-9-entry-checkpoint.md), [release plan](consolidated-release-plan.md).

## Work already delivered

The live release includes advanced workspace/dashboard, product board, quick edit, gallery, brand and actual sizes, packing quantities, per-size photos, private notes, customer archive/quotation history protection, bulk selection, draft navigation, structured AI Exchange with review/audit/replay/reversal, and Ready-gated buyer preview. Do not redevelop these.

## Active work and next actions

- [Issue #10](https://github.com/nileshkchaubey-glitch/catalogue-system/issues/10): designated TEST link and WhatsApp handoff is implemented by Codex in the feature candidate. Fixed synthetic guest content, explicit contact selection/consent, 15-minute expiry, revoke and launch request (not delivery). New migration 20261203193516_catalogue_test_handoff.sql. Codex initially reported build, 19/19 focused tests, 142/144 full units and browser spawn EPERM. Independent Dell QA on the consolidated working tree subsequently passed strict TypeScript (including unused locals/parameters), 144/144 full units, hosted build, and 3/3 focused desktop/mobile browser cases (original simulation, designated TEST link and dashboard). The prior subprocess failures did not recur. Exact 64b0722 real isolated acceptance passed all ten migrations and real desktop/mobile tests; AWS instances stopped. Independent review completed: no SQL authorization bypass found, but two P1 blockers (international destination and stale asynchronous launch) and one P2 stale-link recovery issue blocked that earlier source; all three have since been corrected and verified as below. No production change, actual WhatsApp message or real TEST link has been sent. [Feature report](test-catalogue-handoff.md).
- The three review corrections were implemented on base `d14120e29703ac264f874f4b4e04d0084180a163`. Owners explicitly confirm the masked international destination and country calling code. SQL checks the exact destination against the current consented contact and binds handoff to the prepared revision. The browser discards stale launch responses and reloads authoritative status on handoff or revoke 404. Only the pending TEST migration changed.
- Revised local QA on Node 24.16.0 passed 4/4 targeted units and strict TypeScript. The hosted build passed with a process-local workaround for Vite’s `net use` `spawn EPERM`. Both targeted browser cases stopped before UI interaction at Miniflare’s `workerd` launch with `spawn EPERM` (`errno -4048`). The pinned Supabase check reported Linux amd64, pinned CLI and Docker unavailable. Those sandbox limitations were superseded by the independent Dell and AWS runs below. See the [feature report](test-catalogue-handoff.md#review-corrections-on-d14120e-2026-12-04-ist).
- Independent Dell QA: hosted build PASS without workaround, 145/145 full units PASS and 3/3 targeted browser cases PASS (initial cross-owner fixture revision corrected; assertions retained). Exact revised candidate 4927a344c48d9b8d32783bf4f36b8d818e5b40af passed all ten source migrations and real Auth, SQL-backed TEST recipient checks and desktop/mobile acceptance (SSM 1fb1d232-b83e-4390-8f84-c18607c3a79c, exit 0). Disposable cleanup PASS; both AWS instances stopped. Coordinator scoped review confirms the three prior corrections; no additional exhaustive audit or separate advisor run claimed. Next: release approval, backup/rollback gate and actual owner test-contact acceptance. No hosted changes or actual WhatsApp sends.
- [Issue #9](https://github.com/nileshkchaubey-glitch/catalogue-system/issues/9): provider-independent manual AI Exchange is live. Improve Copy AI Instructions and validate a real supplier PDF/website workflow with owner-reviewed drafts. Direct ChatGPT adapter is feasibility only; no enabled connector or additional paid provider.
- [Issue #8](https://github.com/nileshkchaubey-glitch/catalogue-system/issues/8): primary product-entry and workspace improvements are delivered in the current release. Continue only evidence-based feedback and outstanding practical acceptance; do not reopen completed scope blindly.

GitHub issues #8, #9 and #10 remain open as verified today. No claim that all acceptance items are complete.

## Current maintenance and handoff

The Dell project is consolidated under C:\dev\Catalogue-Studio. Use Development for daily work, Repository for shared Git metadata, 06-Archived-Worktrees for older checkpoints. QA outputs and cleanup candidates are outside the checkout. Preserve source test cases and unique local changes.

Update this file after a material change: exact committed source, live deployment only when verified, test evidence, remaining blockers, and one next action. Do not copy older test results onto newer application code without checking the diff.

Maintenance 2026-12-04 IST: corrected stale R2/public-repository instructions, introduced current status/architecture/workflow/documentation index, removed one compiler-confirmed unused icon import and enabled noUnusedLocals/noUnusedParameters. No broad runtime refactor or deletion of actual tests. Three archived dependency trees were byte-identical; two redundant copies (14,276 files, 548,167,060 logical bytes) removed, one exact offline copy retained with a restoration journal. No production changes. Older unique changes, dependency versions, logs, migrations and rollback artifacts are retained.
