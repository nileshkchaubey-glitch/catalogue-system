# Catalogue Studio productivity and relational evolution

The [verified productivity release candidate](productivity-release-candidate.md)
continues the five checkpoints below and records isolated acceptance and the
remaining owner release approvals.

Initial slice status: local development.
Baseline: e1e4ca8dbc12b734e84d71898ef76f5b3e718976 (Excel and gallery).

## Delivered in this slice

Fast Entry is a separate feature module. It uses existing editor validation,
price history rules and the protected workspace save/CAS contract. Save & Next
retains category, collections and default unit. New products are private drafts.
Duplicate clears name, prices, history, readiness and variant-specific photos;
shared photo reuse is opt-in. Variant TSV paste creates editable draft rows
and replacement requires confirmation. Existing Excel import/export is retained.

The provider-neutral ExtractionProposalV1 type models source provenance, nullable
unknown fields, confidence and evidence. The reviewed-product adapter uses the
same product-entry domain service; it has no direct database write path.
No external AI provider is connected and no paid API is used.

## Relational evolution (design, not yet applied)

Use separate product, pricing, media, customer and sharing repositories with
owner scope, explicit revision checks and bounded cursor pagination. Establish
baseline payload and latency on synthetic 100/1000/5000-variant workspaces.
Move data in additive migrations, never by replacing the existing database.

Proposed relational model (all business records owner-scoped):
- business/owner, department (stable ID + position), category (department FK);
- product family (category FK, revision, archived_at), variant (family FK,
  revision, nullable SKU, unit, numeric purchase/selling, verified availability);
- media (owner-scoped content digest), ordered family/variant media links;
- collection and collection membership (many-to-many);
- price events (append-only, previous/new rate, source, recorded_at);
- customers, immutable quotation snapshots and share grants;
- extraction job (source checksum, format, state, version, idempotency key,
  private source path, created/reviewed timestamps), extraction proposal
  (job FK, field path, nullable suggested value, confidence, evidence locator,
  review status and reviewed value).

Use owner-scoped composite foreign keys, unique normalized SKU/name where
appropriate, RLS and indexes. Preserve stable IDs, exact decimal amounts,
explicit department/gallery order and immutable quote history. Never invent
pack quantities, capacities, purchase costs or availability. Approved fields
may be applied through the same validated product service; AI proposals do not
authorize automatic publication. Proposal expiry and source deletion require
explicit policy; no customer data goes to third-party AI by default.

Add transactional product/variant upserts with per-record revisions and atomic
price events, then paginated reads/search and a measured cutover with synthetic
reconciliation, owner backup, rollback and approval. Do not bypass existing
gateway, sessions or quote guards. No live schema changes in this slice.

## Remaining roadmap

1. Relational repository/schema implementation and isolated reconciliation.
2. Bulk paste across products, inline rate edit and category presets.
3. Central media assignment, verified packaging conversions and catalogue health.
4. Secure expiring buyer shares, customer import and quotation reuse.
5. Private extraction job storage, reviewed proposal UI, provider integration
   only when cost and privacy requirements are approved.

## Essential test policy

Run a production build, focused unit tests for changed logic and one browser
smoke covering the new flow. Run database integration only when database,
auth or storage contracts actually change. No repetitive full Supabase gates
for this UI-only slice. Test with synthetic records only.

## Second implementation slice — 2026-11-29 IST

- Rates > Rate Grid: paginated, searchable variant-level purchase and selling
  price editing with explicit review and confirmation. Blank prices preserve
  existing values; unchanged prices preserve exact representation. Only actual
  selling changes append price history. Existing workspace CAS remains active.
- Catalogue Excel > Paste multiple products: six-column new-product rows or
  eight-column exported rows with stable IDs. Existing parser/validation and
  review flow are reused; imported new variants remain unverified.
- Product library deduplication now uses a Set instead of repeated findIndex
  scans; preserves display order and reduces algorithmic complexity.
- Product-only relational projection maps families, variants, gallery,
  collection memberships and price events into owner-scoped typed rows.
  Tested round-trip retains IDs, exact legacy decimal strings, empty rates and
  explicit order; rejects orphan/cross-owner rows and lossy source fields.
  Taxonomy IDs, persistence, per-record revision APIs and actual SQL migration
  remain pending. Projection is not connected to the live save path.

### Payload baseline (synthetic serialization only)

Five variants per product, short synthetic names, one rate-history entry per
variant, no customers or media: 100 variants = 19,765 bytes, 1,000 = 198,125
bytes, 5,000 = 993,325 bytes. An illustrative single-rate patch including a
record ID and expected revision is 86 bytes. These are measured JSON sizes,
not network timings or an implemented per-record API. Compression, headers,
DB execution, real history, media references and response sizes are excluded.

Validation: 10 focused Excel/entry/rate tests passed; production build passed;
one Chromium end-to-end paste and rate preview/confirmation test passed after
correcting a fixture assumption. Two projection unit tests and final TypeScript
check passed. No full database gate repeated, because no database or gateway
contract was changed. No hosted data/production/main changes.

## Third slice — private normalized staging design

Source SQL is deliberately under supabase/design, outside the migration
directory. It introduces nine private, owner-and-source-revision scoped
relational tables, composite foreign keys, positions, indexes, exact legacy
decimal text plus generated numeric amounts, variant revision IDs, and
appendable price event rows. The operator-only, SECURITY INVOKER stage routine
locks the exact source workspace, writes a new generation atomically,
reconstructs taxonomy/products as JSONB, and refuses any lossy or conflicting
projection. A retry is accepted only if the existing generation still matches
the source. Customers, quotations, media bytes and active workspace are never
written. No client access, public RPC, trigger, hosted migration, or cutover.

The isolated SQL fixture exercises the actual relational DDL and stage
routine using synthetic PostgreSQL roles/tables, two owners with reused
product IDs, legacy prices, explicit and absent department order, stale
source rejection, no direct client grant, cross-generation FK rejection and
rollback of unknown product fields. A single standard public runner test is
required for this newly introduced SQL. This is NOT a full Supabase integration
gate and does not certify production readiness. Run the pinned Supabase
integration with a generated versioned migration and proper gateway changes
before any hosted application. Do not activate this draft schema directly.

Next: add normalized write transactions with record-revision checks and
append-only rate history, a reviewed cutover strategy, and paginated API
read/write contracts. This slice only validates the private staging boundary.

## Fourth slice — record-level rate transaction rehearsal

A separate private rate workspace overlays a verified immutable stage.
Opening it is idempotent, never changes the existing workspace and never
overwrites a previous working copy. Each variant has its own revision.
A narrow purchase/rate update locks only that variant for writing, checks
the exact source and record revisions, validates decimal strings, preserves
unchanged/unknown values and appends old/new prices atomically. Equivalent
decimal values do not create history or a new revision. Audit updates,
deletes and truncates are denied by a trigger. No raw client grants exist.
A bounded keyset page returns at most 100 variants with literal name/size/
category/unit search and current revision, ready for a future owner API.
The legacy workspace and reconciled stage remain unchanged. Source changes
invalidate rehearsal operations rather than silently creating divergence.

These routines are operator-only SECURITY INVOKER in an unexposed design
schema, not a public RPC or activated production write path. Trusted operator
scope is explicit; no end-user authorization is delegated to caller-supplied
owner IDs. Before production, bind owner scope to the active authenticated
session, implement the gateway write capability and atomic cutover of the
authoritative store. Product-family create/edit, bulk transactional updates,
live browser wiring and full Supabase gate still remain.

The focused runner-local fixture extends the existing staging fixture to
check rate revision conflicts, owner-scoped records, exact decimals, atomic
audit/no-op, stale source rejection, pagination and immutable baseline.
No production migrations or data writes are authorized by this test.

## Fifth slice — transactional product family rehearsal

The existing private rate workspace now contains normalized mutable family,
variant metadata, gallery and membership rows alongside rate state and audit.
One idempotent open initializes these tables from the verified stage.
Product create and metadata edit use a family revision, a source lock,
owner-scoped foreign keys, bounded/validated variant commands and atomic
reordering. Initial new-variant prices use the same audited rate transaction.
Existing variant prices cannot be overwritten by the metadata command; the
separate record-revision rate path must be used. Existing variant IDs and
history are retained; deletion requires a future archive workflow. New
variants remain drafts; changed descriptive metadata invalidates prior
verification. Rate pages use working metadata, including newly created
products. Gallery references are syntax checked for new values, but byte
ownership/availability must be verified by the future authenticated gateway.
No public RPC, raw client grants, production cutover or hosted migration.
The focused PostgreSQL fixture covers create, edit, no-op, revision conflict,
duplicate names, invalid price rollback, price audit, preservation of the
legacy stage/source, and isolation. Live API wiring and actual Supabase
integration still remain; this design cannot be directly deployed.
