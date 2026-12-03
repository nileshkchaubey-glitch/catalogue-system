# Issue #10 designated TEST catalogue handoff

The local `feat/test-catalogue-handoff` worktree starts at the released checkpoint `206da6bcdb7dc7391d117f74312c800e0376386c`. GitHub reports that checkpoint is identical to `feat/issue8-9-entry`. GitHub returned no push workflow run or combined status for the checkpoint. The release record identifies the prior real isolated acceptance at `9bf81fa91b0bc55e725c59ef99f5a9cbda618a7e` and the deployed Worker 11. The nine existing migrations match the checkpoint byte for byte. [Consolidated release evidence](issue8-9-entry-checkpoint.md#consolidated-release-live--2026-12-04-ist)

## Owner and guest workflow

In Send, expand **TEST link for a designated contact** and explicitly choose an existing active customer with recorded consent. Review the masked destination and confirm that the number is your own or a designated test number. **Prepare TEST link** shows the exact message, guest preview and expiry. The existing simulated preview is still available under **TEST sample catalogue and handoff**.

**Open WhatsApp for TEST** rechecks the link and its recipient before requesting navigation to WhatsApp. Review and send from WhatsApp yourself. The app reports the launch request and leaves delivery unverified. The signed-out guest sees two synthetic product sizes with a TEST heading and no photos, rates or customer data. Normal collection and quotation eligibility still requires the existing Ready checks.

An owner can revoke the active link after reopening the panel or reloading the workspace. The exact message is available only in the panel that prepared it. Close or reload that panel and the bearer is lost from app state. If a link is no longer usable, prepare a fresh link after checking the current customer and consent. Revocation and expiry stop future opens. A guest who already opened the synthetic sample may still have a copy.

## Database and request boundaries

- The single new migration, `20261203193516_catalogue_test_handoff.sql`, was generated with cached Supabase CLI `2.111.0` using `migration new`. It adds a private, RLS-protected table with one row per owner and one preparation per minute. The fixed maximum lifetime is 15 minutes. The separate TEST routes accept a narrow command shape and build the sample and message in code.
- PostgreSQL stores the token digest, owner and customer record keys, selected customer revision, workspace activation and link timestamps. The TEST table stores no name, phone, payload or send record. The 256-bit bearer is carried in the URL fragment and passed to the guest check in a POST body. The TEST HTTP responses use `no-store` and `no-referrer`. The implementation logs no request bodies, tokens or launch URLs.
- Preparation checks the reviewed workspace revision, active owner session, write capability and the selected record's current consent, archive state and number. Handoff also checks the exact bearer, owner, activation, customer revision and expiry before using the current saved number. A change to the customer record invalidates earlier links even if the old number or consent is later restored. Related writes and TEST management use the existing owner advisory lock. A launch already handed to an external app cannot be recalled.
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
