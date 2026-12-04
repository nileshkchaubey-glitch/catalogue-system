# Issue #10 designated TEST catalogue handoff

The local `feat/test-catalogue-handoff` worktree starts at the released checkpoint `206da6bcdb7dc7391d117f74312c800e0376386c`. GitHub reports that checkpoint is identical to `feat/issue8-9-entry`. GitHub returned no push workflow run or combined status for the checkpoint. The release record identifies the prior real isolated acceptance at `9bf81fa91b0bc55e725c59ef99f5a9cbda618a7e` and the deployed Worker 11. The nine existing migrations match the checkpoint byte for byte. [Consolidated release evidence](issue8-9-entry-checkpoint.md#consolidated-release-live--2026-12-04-ist)

## Owner and guest workflow

In Send, expand **TEST link for a designated contact** and choose an existing active customer with recorded consent. Choose **India (+91), local 10-digit mobile** for a local Indian mobile, or enter the country calling code that the saved international number already includes. Review the mask, which shows the calling code and final four digits, and confirm that this is your own or a designated test number. **Prepare TEST link** shows the exact message, guest preview and expiry. The existing simulated preview is still available under **TEST sample catalogue and handoff**.

**Open WhatsApp for TEST** rechecks the link and its recipient before requesting navigation to WhatsApp. Review and send from WhatsApp yourself. The app reports the launch request and leaves delivery unverified. The signed-out guest sees two synthetic product sizes with a TEST heading and no photos, rates or customer data. Normal collection and quotation eligibility still requires the existing Ready checks.

An owner can revoke the active link after reopening the panel or reloading the workspace. The exact message is available only in the panel that prepared it. Close or reload that panel and the bearer is lost from app state. A handoff or revoke 404 clears the prepared bearer and reloads current link status so the owner can revoke an active replacement or prepare again after reviewing the contact. Revocation and expiry stop future opens. A guest who already opened the synthetic sample may still have a copy.

## Database and request boundaries

- The single new migration, `20261203193516_catalogue_test_handoff.sql`, was generated with cached Supabase CLI `2.111.0` using `migration new`. It adds a private, RLS-protected table with one row per owner and one preparation per minute. The fixed maximum lifetime is 15 minutes. The separate TEST routes accept a narrow command shape and build the sample and message in code.
- PostgreSQL stores the token digest, owner and customer record keys, reviewed dialing choice, customer and workspace revisions, workspace activation and link timestamps. The TEST table stores no name, phone, payload or send record. The 256-bit bearer is carried in the URL fragment and passed to the guest check in a POST body. The TEST HTTP responses use `no-store` and `no-referrer`. The implementation logs no request bodies, tokens or launch URLs.
- Preparation checks the reviewed workspace revision, active owner session, write capability and the selected record's current consent, archive state and exact reviewed destination. Handoff verifies the bearer, link, dialing choice, exact destination, owner, activation, prepared workspace and customer revisions, consent and expiry against current SQL-authorized data. The browser rechecks the committed review and expiry before navigating and closes a reserved tab when the review changes. A change to the customer record invalidates earlier guest links even if the old number or consent is later restored. Related writes and TEST management use the existing owner advisory lock. A launch already handed to an external app cannot be recalled.
- Public RPCs are security invoker wrappers. The private owner function uses the existing restricted workspace writer and RLS. The private guest check uses a dedicated non-login, non-bypass role with explicit grants. It reads only TEST link state and workspace/customer revision metadata, and returns a boolean. Its role cannot read customer values. Both functions have an empty `search_path`.

## Acceptance evidence and remaining gates

| Gate | Result |
| --- | --- |
| Build and typecheck | Passed on cached Node `24.16.0` with the installed dependencies. The packaged `/share` and `/share/test` pages returned HTTP 200 and `Referrer-Policy: no-referrer`. A temporary process-local preload skipped Vite's optional Windows `net use` lookup, which failed with `spawn EPERM` in the managed sandbox. The preload was removed. |
| Focused unit and gateway checks | 19 passed. Includes the synthetic projection, owner/profile/origin and capability boundary, rejected arbitrary data, digest handling, exact WhatsApp URL and message construction, and revoke. |
| Full unit suite | 142 of 144 passed. Two existing migration diagnostics tests failed because the Windows sandbox denied child process launch. One could not launch the fixture command and the timeout test observed permission denial. |
| Desktop and mobile Chromium | The original simulation and new designated-contact case were attempted with Chrome and Edge. `spawn EPERM` blocked both browsers before UI interaction. The new test intercepts WhatsApp navigation and checks zero Ready, explicit confirmation, masked destination and exact message, signed-out sample, revoke after reload, expiry, consent denial, cross-owner rejection and unchanged workspace. |
| Pinned disposable Supabase | The local prerequisite check stopped before starting an environment. The Windows runner lacks the required Linux amd64 Docker runtime. The integration inventory includes the tenth migration and adds concurrent prepare, cooldown, expiry, revoke, consent withdrawal, archive, same-mask number change, cross-owner, session/key boundaries and catalogue/quotation integrity assertions. These assertions and SQL privileges still require the exact candidate on the pinned stack. |

The local standalone Worker build has SHA-256 `f729e1d1eaf5066a0c125cf296369e80dfca956c0afccdad7d13d4b85450c755`. That Codex result describes the initial worktree, before the independent maintenance checkpoint. The feature remains non-production.

The coordinator's release gate is the exact reviewed candidate under the pinned Linux amd64 Supabase runtime using `node scripts/run-supabase-acceptance.mjs --execute-isolated`, plus the focused desktop and touch-browser tests using the resulting build. Check the new grants and RLS with local database advisors. An owner-designated WhatsApp Web and mobile handoff remains an independent owner acceptance step. Do not publish a bearer, recipient or launch URL in evidence. Hosted migration and Worker deployment require separate approval. If a future release needs code rollback, Worker 11 is the current checkpoint and the migration is additive.

## Independent Dell verification (2026-12-04 IST)

Strict typecheck PASS; full unit suite 144/144 PASS; hosted build PASS; focused browser suite 3/3 PASS (synthetic simulation, designated contact/TEST link with intercepted WhatsApp launch, dashboard; desktop and 390px touch). The sandbox subprocess errors did not recur. Saved as a development checkpoint only. Independent SQL/security review, real isolated acceptance of the tenth migration, owner actual WhatsApp acceptance and separate release approval remain outstanding. No hosted changes or real message sent.

## Real isolated acceptance and independent review (2026-12-04 IST)

Exact tested application commit: 64b0722f8d3e0b5fcba26a2cd73973326ecba932. AWS SSM command fa157a89-1ae2-4e45-8da6-445538a868ad exited 0; log /opt/catalogue-qa/test-handoff-64b0722-acceptance.log. Linux Worker bundle SHA256 19635dca16205ad65dc1ceda4c2b6a6ace9f782b869ed01391ebceea5bbd8554. Pinned CLI 2.111.0 and immutable linux/amd64 Postgres image manifest verified. Ten source migrations, legacy recovery and rollback, real Auth/session/write boundary, media, CAS, quote integrity, notes, buyer privacy, customer archive, TEST recipient/consent/expiry/revocation/cross-owner and synthetic guest, AI Exchange, desktop/mobile real-stack acceptance PASS. Disposable cleanup PASS, no labelled disposable resources remained, unrelated n8n preserved. Both existing AWS instances verified stopped. This is evidence for 64b0722 only.

Independent Codex read-only review completed on the same SHA against released checkpoint 206da6b. Session 01a23f71-403c-7843-82b1-4605e19e1838. The PowerShell stderr wrapper exited 1, but the Codex session has an explicit task_complete event and full final review; no source changes. No SQL authorization bypass or normal buyer privacy regression found. Two P1 blockers and one P2 recovery issue:

1. Ten-digit Indian local phone numbers accepted by the customer form are sent unchanged to wa.me. Require explicit review of the normalized international destination (India +91 only when explicitly established) and revalidate at handoff. No silent country assumption or mutation of customer records. Cover local-format and existing country-coded contacts.
2. A delayed successful handoff response can still navigate after the UI learns the selected recipient/revision/consent changed. Invalidate pending action on review state changes, compare live state immediately before navigation, close reserved tab on mismatch; test a delayed response and workspace refresh.
3. A stale tab's handoff/revoke 404 leaves cached old link blocking preparation until expiry; refresh authoritative status and preserve the replacement link's revoke control.

WhatsApp official click-to-chat documentation: https://faq.whatsapp.com/5913398998672934/ requires a full international number. No actual customer message or hosted change. Next: correct only the three findings; targeted local regressions, independent scoped review and exact revised isolated acceptance before release.

## Review corrections on d14120e (2026-12-04 IST)

Uncommitted changes on `d14120e29703ac264f874f4b4e04d0084180a163` address the three findings above. Choosing and confirming India’s local mobile format adds `91` for this handoff only. The international option preserves the saved number after the owner confirms its existing calling code and exact masked destination. The pending TEST migration binds the chosen dialing interpretation and prepared workspace revision to the link. The nine released migration files are byte-for-byte unchanged. The candidate remains undeployed.

| Revised candidate check | Result |
| --- | --- |
| Targeted unit tests | 4/4 passed across `tests/test-catalogue.test.mjs` and `tests/buyer-projection.test.mjs`. Coverage includes an unconfirmed local number, explicit `+91` normalization, existing international numbers, a same-suffix mismatch, an upstream destination mismatch, guest privacy and owner boundaries. |
| Strict TypeScript and hosted build | TypeScript passed. The standard build stopped at Vite’s optional Windows `net use` lookup with `spawn EPERM`. The client and hosted Worker bundle then built successfully with a process-local skip of that lookup using the pinned Node `24.16.0` and existing dependencies. Worker SHA-256 `7935a9495924c5a882fa2ce0a1dfcc7d6cfd0dd9ed749df180b814c7d9742d3d`. |
| Desktop and 390px touch browser | Both targeted cases stopped before Chromium at Miniflare `Runtime.updateConfig` launching `workerd` with `Error: spawn EPERM` (`errno: -4048`, `syscall: spawn`). The new intercepted-navigation assertions cover explicit local review, a held successful launch response during a workspace refresh, reserved-tab closure, expiry recovery and revocation of a replacement link. They remain unverified in the browser. |
| Pinned disposable Supabase | `--check` reported `Linux amd64: UNAVAILABLE`, `Pinned Supabase CLI: UNAVAILABLE` and `Docker CLI: UNAVAILABLE`. The updated real-stack assertions passed JavaScript syntax checking. The migration and SQL-backed assertions await the pinned runtime. |

Next checkpoint requires the focused browser cases and revised isolated acceptance on permitted runners. The prior application commit’s verification remains recorded above. No live changes or WhatsApp sends took place.

### Independent corrections verification (2026-12-04 IST)

Independent Dell QA on the corrected working tree: Node 24.16.0 hosted build PASS without the sandbox workaround; full unit suite 145/145 PASS. Initial browser run: fresh buyer preview and zero-Ready TEST simulation passed; designated handoff case received 400 for a cross-owner request instead of the intended 404 because the other synthetic account did not supply a valid workspace revision. Corrected the test to submit the original prepared link's valid reviewed revision (the exact attempted access), not to accept 400. The application code and security assertion remain unchanged. Final send-test-handoff browser run 2/2 PASS on desktop and 390px touch, including explicit local India dialing, intercepted WhatsApp destination/message, held successful response discarded on contact/consent changes, and authoritative replacement-link recovery. Together with the unchanged buyer-preview build's passing check, 3/3 targeted browser cases have passing evidence. QA logs: 02-QA-Evidence/20261204-test-handoff-corrections. The pending tenth SQL migration has changed; the earlier successful real acceptance on 64b0722 does not prove the revised SQL. Exact revised isolated acceptance and scoped review remain required before release. No live changes or actual WhatsApp sends.

## Corrected candidate acceptance (2026-12-04 IST)

Exact tested commit: 4927a344c48d9b8d32783bf4f36b8d818e5b40af.
Pending TEST migration: 20261203193516_catalogue_test_handoff.sql, Git blob 292ea05e71a9b3bb3f3b3d176029384c86246e83.
AWS SSM command: 1fb1d232-b83e-4390-8f84-c18607c3a79c; exit 0.
AWS log: /opt/catalogue-qa/test-handoff-4927a34-acceptance.log.
Linux hosted Worker SHA256: b8e5c4a5d9d01fca36a79c15c04ade6efed1abe5579781642604958205588e3d.

Verified pinned Supabase CLI 2.111.0, Linux amd64 Docker and immutable Postgres image manifest. All ten source migrations PASS, including revised TEST migration. Real Auth/session/write boundary, private media, concurrent CAS, quote integrity, private notes, buyer revocation, customer archive, designated TEST destination validation and owner isolation, AI Exchange, rollback and real desktop/mobile Chromium PASS. Disposable cleanup PASS; no labelled disposable resources remained, unrelated n8n preserved. Both AWS machines verified stopped.

Coordinator scoped review of the corrected source and test changes: owner/session and write-key boundary unchanged, no new guest access to private customer values; exact reviewed destination and revision checked by SQL and Worker; browser checks current reviewed state and expected URL immediately before navigation and closes stale reserved tabs; 404 reloads authoritative status without revoking a replacement automatically. Prior three findings addressed in the tested contract. Local full units 145/145 and three focused desktop/mobile cases passed as documented above. The review is limited to those corrections, not a new exhaustive independent audit. Country calling code is owner-confirmed, not verified against a complete international numbering-plan database or WhatsApp registration. A real owner-designated recipient and external WhatsApp navigation remain untested. A separate database-advisor run was not captured in this gate. No production migration, deployment, main merge or real WhatsApp message performed.

Next: release decision and appropriate backup/rollback gate, then owner actual contact acceptance. Do not repeat passing QA on this exact source unless code or runtime changes.

## Live release (2026-12-04 IST)

Owner explicitly approved production deployment and waived fresh backup/restore rehearsal because all current app data is test data. This waiver is scoped to this release; no production data reset or delete was requested or performed.

- Verified app/QA source: 4927a344c48d9b8d32783bf4f36b8d818e5b40af; pre-release documentation: 70c86d7202ce79f34f9d6c680fa0a42f70298c09. Full units 145/145, targeted desktop/mobile browser cases 3/3, real isolated ten-migration acceptance PASS; no repeated full tests for deployment.
- Dell artifact SHA256: 7935a9495924c5a882fa2ce0a1dfcc7d6cfd0dd9ed749df180b814c7d9742d3d, 3580544 bytes. Transfer decompression/hash and five inherited binding names/types verified.
- Hosted migration 20261204081038 catalogue_test_handoff corresponds to reviewed source 20261203193516_catalogue_test_handoff.sql, Git blob 292ea05e71a9b3bb3f3b3d176029384c86246e83. Applied once, history total 11. RLS enabled, anon/authenticated direct table read denied, authenticated insert denied, anon management RPC denied, intended authenticated management and anon guest function grants present. TEST table initially empty.
- Cloudflare Worker 12 bad06fdd-9f62-4f93-a260-781bb512e7c1, deployment 497d665a-d2fb-44fe-a0ff-293adf92b9ed, 100% live traffic verified. Previous Worker 11 8b05368a-28bb-4209-b3f6-dbf9aeea01b4 retained for code rollback; preserve additive schema and post-release writes, never treat code rollback as data recovery.
- Live smoke: root 200 and exact HTML hash, seven protected endpoints 401, TEST page 200, invalid synthetic TEST bearer 404, CSP and nosniff present. All 17 actual application assets (HTML, logo, nine JS/CSS assets and six OCR assets) match local SHA256. Initial smoke wrapper encountered 404 for the deployment-only _headers config file after all application asset checks passed; expected non-public configuration, not an application asset. This is a signed-out smoke, not owner-authenticated acceptance.
- Hosted security advisors unchanged: INFO private recovery RLS enabled without policy; WARN leaked password protection disabled. No new advisory or paid upgrade. No real WhatsApp send, no actual recipient acceptance, no main merge or GitHub Release publication.
- Next: owner practical TEST contact preview/WhatsApp handoff, then Issue #9 manual AI Exchange Copy AI Instructions and supplier PDF/website draft import. Do not reimplement completed TEST flow or repeat passed source QA without changes.

Release evidence: 04-Release-Artifacts/TEST-handoff-4927a34-verified on Dell.
