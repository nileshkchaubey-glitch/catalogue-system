# Development checkpoint

> Historical record. For the verified current release, source of truth, and remaining work, read [CURRENT_STATUS.md](CURRENT_STATUS.md). Do not execute obsolete release instructions.

The production-equivalent source on `main` comes from the previously deployed
Sites commit `bae88f180b8db06fa0220d874c0be01a866b0cb6`. All application source,
the brand asset and the original fixture test are carried forward byte for
byte. The public export adds development documentation, a dependency lockfile,
and a hosting template in place of the live deployment identifier.

The deployed implementation supports hierarchical product browsing, overlapping
collections, shared and per-size photos, rate history, customer permission,
buyer enquiry and WhatsApp snapshots. Deployment and its R2 workspace are
independent of this source repository.

The `checkpoint/enterprise-wip` branch preserves an uncommitted working copy
from the same source revision. It contains partial schema 3 migration and
validation, editable taxonomy in the item form, purchase pricing, markup
calculation, photo galleries, upload and confirmation helpers. The new schema
and helper modules still need to be wired into the main workspace, quote
sharing, keyboard navigation and bulk price workflows. The older client
entry point and tests target schema 2. Treat this branch as unfinished
development and start integration from its exact commit.

The local integration on `feat/enterprise-integration` connects the schema 3
item editor to workspace taxonomy, search and revision-guarded saves. The
editor can save taxonomy, collections, galleries and purchase prices alongside
the item. Buyer projections keep pricing, rate history and contacts private.
Bulk pricing and quote records remain follow-up work.

For the later production storage transition, establish stable record IDs and
a normalized transactional store, then migrate taxonomy, families, variants,
customers, price history and media references using a repeatable import with
row-count and field-level reconciliation. Keep an immutable per-customer quote
record with a price snapshot. Validate permission boundaries and concurrent
updates before enabling team access. Move high-volume imports and image
processing to resumable jobs once catalogue size warrants it.

## Secure backend and quotations checkpoint � 2026-11-27

The feature branch adds a provisioned-owner login, private media gateway,
revisioned workspace bridge, non-destructive staging, customer-specific quote
snapshots, bulk pricing and browser acceptance fixtures. It does not activate
an imported workspace or replace the deployed R2 source of truth.

Verification on the locked source: TypeScript and production build passed;
16 regression tests passed. The interactive Windows Codex run reported all
7 browser-suite tests passed at desktop 1366x900 and touch-mobile 390x844.
An independent non-interactive remote Windows run passed four top-level
browser/Worker/launcher tests but Chrome exited at startup (code 0), so its
interactive workflow was not independently reproduced. Keep browser sandbox
security enabled. At that revision, authenticated owners could bypass Worker
validation through direct Data API workspace writes.

## Worker write boundary checkpoint

Starting from `2207195d6b8a75ae4b878831742e1735927bb2e8` on
`feat/supabase-security-hardening`, migration `20261127000300` removes the raw
active-workspace write grants. The Worker validates the document and saved
quote transition, then uses an owner- and live-session-scoped CAS RPC with a
Worker-only credential. Quote confirmation preserves existing catalogue data
and rate history. The migration makes no changes to saved data.

On Windows with Node 26.2.0, `npm run typecheck`, 24 regression tests,
`npm run build`, and both packaged Worker tests passed using synthetic
fixtures. The prior interactive Chromium result applies to the starting
commit. This checkpoint ran the packaged API tests. The optional local
workerd smoke test was blocked at process startup by Windows spawn EPERM.

Real SQL, Data API, Auth and Storage checks remain pending. This environment
had no Docker, Supabase CLI, PostgreSQL executables or listening local stack.
The existing PostgreSQL directory contained only `data`, and WSL enumeration
returned `E_ACCESSDENIED`. The rolled-back SQL fixture is ready for the next
disposable stack run. Hosted URL approval, export and media backup and
reconciliation, and any eventual cutover remain separate.

## Local runtime compatibility checkpoint

The interrupted runtime work has been recovered from the review checkout.
Supabase CLI v2.111.0's tagged Dockerfile uses PostgreSQL 17.6.1.156; the
PostgreSQL release's Nix build pins Supautils 3.4.0. Upstream releases 3.2.2
and 3.2.3 document fixes for the permission-denial and special-grantee crashes.
The CLI archive hashes were checked against the release metadata.

The disposable gate now prepares the manifest-pinned amd64 image, verifies
its config ID and the running container's image and project label before
database operations, and executes rollback-only role and permission probes
before the migration rehearsal. The ECR public registry independently returned the exact linux/amd64
manifest and config digest recorded in the pin. Actual Docker execution
remains to be verified.
Local unit tests exercise runtime mismatch and command-failure paths.
The previous migration diagnostics and historical CI authorization guard
remain intact; the old one-time workflow is not armed for a new run.

References:
- https://github.com/supabase/cli/releases/tag/v2.111.0
- https://github.com/supabase/postgres/blob/17.6.1.156/nix/ext/supautils.nix
- https://github.com/supabase/supautils/releases/tag/v3.2.2
- https://github.com/supabase/supautils/releases/tag/v3.2.3

Real Docker runtime and HTTP acceptance are still required. No live R2 or
hosted Supabase changes are part of this local checkpoint.

Dell review: 33/33 regression tests, build and all five synthetic browser/Worker
tests passed (Chrome 158, desktop 1366x900 and touch 390x844). No Docker or
Supabase CLI executable is available on the Dell PATH.

## Continuous development release-preparation checkpoint, 2026-11-28

GitHub run 46109346577 (job 140869170731), exact feature commit
03a2caca8c0805224c2dda7c17c89a1e97431384, attempt 1, SUCCESS. All 45
regressions, production build, revised database compatibility/rollback,
real Auth and private Storage, quote/owner/CAS protections, offline recovery
and real synthetic media/archive staging without activation, desktop/mobile
Chromium, and disposable cleanup passed. No actual business data was used.

UI follow-up 1a4bbcb0b8b04a2fadf1350fac2579985fdac1a5 passed local
production build and all 8 packaged Worker/browser tests on Dell Chrome 158,
including product editor inline taxonomy, keyboard save, confirmations,
mobile header overflow fix and reload. No backend/SQL/workflow changes.
See release-handover.md for current gates and AGENTS.md for owner constraints.
Original authorized Sites data export is still unavailable. No main merge,
hosted migration, release publication or deployment has occurred.
