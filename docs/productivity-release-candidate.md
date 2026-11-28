# Catalogue Studio productivity release candidate

This candidate continues `feat/productivity-20261128` from
`2c3777a1bf3229061c0120d21459801bc616b95d`. Tested source
`3224cf8a4081cc8bdd5b2f97e7d48d6747263fb0` passed the pinned isolated gate.
Apply production changes only after the owner approves the reviewed commit
and operating checklist. [Draft PR #3](https://github.com/nileshkchaubey-glitch/catalogue-system/pull/3) ·
[Passing run 46185074255](https://github.com/nileshkchaubey-glitch/catalogue-system/actions/runs/46185074255)

## Persistence and activation

- `20261128194321_catalogue_relational_repository.sql` adds revisioned owner,
  settings, family, variant, customer, quotation and extraction records.
  Variants reference their owner and parent family in PostgreSQL. Rates retain
  their exact input strings and have typed numeric amounts for reporting. A
  price edit and its before/after audit row commit together. Archived product
  and variant records retain their stable IDs, ordering, photos and rate history.
- `20261128195112_catalogue_buyer_shares.sql` adds expiring share grants in a
  private schema. The buyer projection returns only explicitly allowed fields.
  The link token is available to the owner when prepared and is stored only as
  a digest. Prepared, manually marked sent and first opened are distinct events.
- Every write uses a live Supabase owner session and the existing Worker-only
  capability. A browser profile ID is a session-change check. The database uses
  the authenticated session to choose the owner. The legacy and record writers
  share an owner lock, and the record store has workspace and row revisions.
- `CATALOGUE_RELATIONAL_ENABLED=true` selects the record-aware Worker transport.
  The first authenticated write atomically stages an existing Supabase document
  from its guarded revision, reconstructs it for exact JSONB equality and applies
  the edit. For an empty workspace it uses the built-in taxonomy and collections.
  The Worker validates referenced private JPEG bytes and their SHA-256 digest at
  activation and checks new references afterward. The legacy document becomes a
  frozen rollback checkpoint while the relational head is active. Legacy reads
  hide that checkpoint from ordinary clients and legacy writes conflict.
- The previous `supabase/design` files remain historical rehearsals. Run the
  versioned migrations and read the existing [staging guide](supabase-staging.md)
  for the pinned runtime and backup tools. Use the mapping in the
  [release handover](release-handover.md) to reconcile the first three migration
  versions before any approved hosted apply. Do not blindly apply them again.

## Acceptance evidence

- [x] Node 24 build and 66 regression tests passed. The Windows package measured
  710,241 bytes and 243,666 bytes gzip.
- [x] The five versioned migrations applied on the pinned Linux amd64 Supabase
  runtime. The gate passed reconciliation, active-session Auth, raw write and
  cross-owner denial, private Storage byte and digest checks, legacy-to-record
  cutover, record and workspace conflicts, atomic audit, quotation consent and
  immutability, revocable and expiring links, rollback, and first save.
- [x] Chromium passed 1366 × 900 desktop and 390 × 844 touch mobile Fast Entry,
  Rate Grid, anonymous buyer sharing, and sign-in and sign-out against real
  Supabase. Local fixture smoke also covered consecutive Fast Entry, multi-item
  paste, Excel import and export, gallery reorder, form recovery and customer
  import. Disposable infrastructure cleanup passed.

The [first run](https://github.com/nileshkchaubey-glitch/catalogue-system/actions/runs/46184733828)
passed the real API and database checks and stopped at a Chromium navigation
helper that treated the buyer URL fragment as a pathname. The corrected run
exercised that fragment and verified rate history against each selling change.

## Backup, reconciliation and rollback

For the owner's selected fresh launch, keep the old Sites/R2 catalogue outside
the activation. An authorized upgrade of an existing workspace starts with an
owner-controlled database backup and verified copies of all content-addressed
photos. For imported R2 archives, use the existing offline bundle and staging
tools in an isolated environment and retain the original bytes and separately
recorded digest. Compare owner, source revision, document, stable IDs, explicit
order, price strings, photo hashes and immutable quotations. Freeze writes for
the final source read. Do not enable production activation while any item differs.

Keep a database backup that includes the private record, rate audit, recovery
and buyer share tables, alongside a private copy of the referenced Storage
objects. The offline workspace/media bundle alone contains the active document;
the database backup is required for archived rows, the audit ledger and shares.
Record both backup locations and digests privately. Perform a restore into an
isolated database and check the same reconciliation and access rules.

To roll back, freeze writes and take a fresh private backup. A database operator
calls `catalogue_private.rollback_record_workspace(owner_uuid, expected_revision)`
inside a transaction against the checked active head. A null return indicates a
revision conflict. The operation reconstructs the current document, saves an
exact private recovery checkpoint, restores that document including post-cutover
confirmed quotations to a new legacy revision, verifies readback and deactivates
the record head. The original quote guards remain in place for ordinary writes.
After checking the legacy document and revision, disable the relational binding
or restore the prior Worker. Existing share links from the deactivated head
expire for access purposes. The operator retains archived rows and audit data
for recovery. Re-enabling record transport and saving reactivates from the latest
checked legacy document. Never restore an old snapshot over post-cutover writes.

## Owner workflows

- **Products**. Fast Entry keeps private drafts and can remember an explicitly
  chosen category unit and size suggestions. Keep for later saves the working
  entry privately and Restore saved private entry reloads it. Product editing
  accepts unique SKUs and a user-verified whole pieces-per-unit conversion.
- **Catalogue tools**. Catalogue health links missing photos, unverified sizes
  and missing rates to the editor. Image manager previews private images and can
  assign selected images to multiple products, preserving existing cover photos.
  Bulk collections changes selected memberships in one save. Archive and restore
  preserves variants and history, including individual variant removals.
- **Rates and Excel**. Existing editing, bulk markup, Rate Grid, import, export
  and paste use record changes. Rate-only saves of up to 1,000 variants read the
  affected records and verify their revisions before committing the transaction.
- **Customers and shares**. Paste customer rows in Name, Phone and optional
  Collection order and review before saving. Imported contacts begin without
  consent. Reuse a confirmed quote in a new draft, and review overrides before
  confirming. Prepare a read-only link for verified catalogue entries or a
  confirmed quotation with current recipient consent. Copy it explicitly, mark
  it sent when appropriate, and revoke it from Share links. Buyers choose Open,
  then can print or save the displayed snapshot to PDF from their browser.
- **Extraction review**. Import an `ExtractionProposalV1` JSON with the original
  source file or use the synthetic example. The browser verifies its SHA-256
  locally. The private job keeps the proposal and per-field evidence, never the
  original file bytes. Review each chosen product and explicitly apply it as a
  private draft. Unknown prices can remain blank. The same source type and
  checksum reopen the existing job instead of creating duplicates.

## Performance and limitations

The Windows Node 24 synthetic baseline used five variants per family. This
measure covers serialization and client-side diff plus reconstruction, with
one warm-up and the median of 20 iterations. It excludes network, Storage,
database runtime, compression and hosted Worker CPU.

| Variants | Workspace JSON | Single-variant PATCH | Windows median | Public CI median |
| ---: | ---: | ---: | ---: | ---: |
| 100 | 19,745 bytes | 302 bytes | 0.42 ms | 0.34 ms |
| 1,000 | 197,925 bytes | 302 bytes | 3.03 ms | 1.89 ms |
| 5,000 | 992,325 bytes | 302 bytes | 16.86 ms | 10.29 ms |

The run also measured 199 ms for the combined synthetic concurrent-write,
stale-record rejection and readback exercise on the isolated local stack. This
is elapsed time for the sequence. Hosted request latency and Worker CPU remain
unmeasured.

Paginated records and archived lists use bounded pages. The general editor
still loads a compatibility workspace view, and non-rate commands validate the
resulting catalogue. Large activations can be limited by private Storage
subrequests. Before approving a larger hosted catalogue, measure reconciling its
media and representative Worker CPU within the actual plan. Confirm the hosting
account's free-plan status and monitor caps. The synthetic benchmarks do not
certify hosted performance or cost.

Buyer links contain text and approved quotation prices. Images remain in the
private owner preview and image manager. A buyer can keep a printed or saved
copy of information already displayed. The app performs no automatic sending.
The extraction integration is an offline proposal contract. External OCR
and AI are disabled pending an approved provider, credentials, consent,
data-handling terms and any cost approval.

## Release checklist

- [x] Verify the exact candidate with pinned isolated Auth, Storage, migration,
  conflict, audit, rollback and desktop/mobile acceptance.
- [ ] Owner reviews the exact candidate and evidence in the PR.
- [ ] Confirm hosted Free capacity, the approved origin and private credentials
  for the dedicated catalogue project. Keep the old Sites/R2 data untouched.
- [ ] Reconcile version history, verify independent backups and obtain explicit
  owner approval before applying the hosted record and share migrations.
- [ ] Obtain final approval before changing hosting, activating the Worker,
  merging to `main` or publishing a release. Complete the first-launch owner
  smoke and verify the rollback procedure against the approved environment.
