# Architecture and code map

This map describes the existing app. Do not rebuild or introduce parallel editors, storage engines or validation paths.

## Request and persistence flow

React workspace (src/main.tsx, session.tsx) -> same-origin Worker gateway (server/index.mjs, gateway.mjs) -> authenticated Supabase adapter (server/supabase.mjs) -> private relational workspace records, scoped RPCs and private media. Browser uses HTTP-only session cookies. Owner/profile checks and Worker-only write capability protect private writes; shared workspace revision/CAS protects concurrent edits. Shared contracts are used by client, server and tests.

## Where to make changes

| Area | Primary code |
| --- | --- |
| App shell, navigation and dialogs | src/main.tsx, src/ui.tsx, src/session.tsx, src/confirm.ts, src/labels.ts |
| Catalogue state, family/variant model | src/model.ts, src/editor.ts, src/family.tsx, src/forms.tsx, src/features/catalogue-data/, shared/workspace-records.mjs |
| Product entry and import | src/features/product-entry/, src/catalogue-excel-dialog.tsx, src/catalogue-excel.ts, src/catalogue-excel.worker.ts |
| Product browse/selection and board | src/features/catalogue-browser/, src/product-actions.ts, src/readiness-progress.tsx |
| Taxonomy and collections | src/features/taxonomy/, src/collection-builder.tsx, shared/taxonomy.json, shared/collection-order.mjs |
| Pricing, MRP and packing | src/features/pricing/RateRegister.tsx (paged variant directory), RateGridForm.tsx, src/pricing.ts, src/bulk-pricing.tsx, shared/mrp.mjs, shared/packing.mjs, shared/quote-pricing.mjs |
| Gallery and per-size photos | src/gallery.tsx, src/visual-photo-assignment.tsx, src/photo-assignments.ts, shared/workspace-media.mjs |
| Dashboard and private notes | src/smart-dashboard.tsx, src/use-private-notes.ts, server/private-notes.mjs, shared/private-notes.mjs |
| Customer actions and quotations | src/customer-actions.tsx, src/quotations.tsx, shared/customer-archive.mjs, shared/quote-pricing.mjs |
| Normal buyer catalogue | src/buyer-shares.tsx, src/buyer-share-photos.ts, server/buyer-shares.mjs, shared/buyer-projection.mjs, shared/buyer-photos.mjs |
| Designated synthetic TEST (pending feature) | src/test-catalogue-handoff.tsx, server/test-catalogue.mjs, pending test-handoff migration, docs/test-catalogue-handoff.md |
| Manual AI Exchange | src/features/product-entry/AIProposalReview.tsx, server/ai-exchange.mjs, shared/ai-exchange.mjs, docs/ai-exchange.md |
| Optional provider extraction | server/ai-extract-route.mjs, ai-provider-* and aws-ai-pilot.mjs; disabled until separately authorized |
| Styles | src/style.css, src/organization.css; src/styles/tokens.css, workspace.css and dashboard.css |
| Worker packaging | scripts/bundle.mjs, vite.config.mjs, wrangler.json |
| Schema and data contracts | supabase/migrations/, shared/workspace-records.mjs, server/supabase.mjs |
| QA | tests/*.test.mjs, tests/browser/, tests/integration/, scripts/run-supabase-acceptance.mjs |

## Invariants

- Family and variant identities remain stable through taxonomy, names, and collection edits. Unknown fields are blank, never guessed. Draft is not Ready.
- Price, MRP, packing, consent, archive and immutable quotation rules are enforced by shared/server/database contracts. A normal collection link includes only approved Ready sizes; rates and private costs/notes are excluded.
- Guest links are bearer-controlled, expiry/revocation-limited snapshots. Do not expose customer or owner data beyond the approved buyer payload. Actual WhatsApp delivery is not inferred from launch.
- AI proposals are private, selected, reviewed, version-guarded and audited. No automatic publication, ready state, destructive merge or price overwrite.
- Migration files already applied are immutable. New changes use a new migration and isolated QA. No production data in tests.
- Legacy migration/recovery code and optional disabled providers may have non-UI entry points. Static unused checks alone do not authorize deletion.

See [current status](CURRENT_STATUS.md) to distinguish deployed modules from feature-only work, and [documentation index](INDEX.md) for detailed contracts.
