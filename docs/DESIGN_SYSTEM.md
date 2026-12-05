# Catalogue Studio design system

The development candidate uses Quiet Workspace as the primary layout, with a compact mobile shell, a photo-led Cards view and a dense desktop Rates register. The source of truth is the existing React, TypeScript and CSS application. The prototype is design reference material.

## Workspace presentation

- Use the XL Traders mark, Catalogue Studio name, indigo actions, cool-slate surfaces and the existing semantic status colours. Shared panel, control and touch dimensions live in [tokens.css](../src/styles/tokens.css).
- [workspace.css](../src/styles/workspace.css) applies the same spacing and control geometry to the five main workspace destinations, shared dialogs, sign-in and buyer surfaces. Desktop keeps the workspace rail. At 800 CSS pixels and below, the compact masthead leaves space for content and the five destinations move to bottom navigation. Toolbar icons retain accessible names. Skip to content targets the active main region.
- Products starts in List view. Search and the Filters disclosure precede the list, with Cards and Board available from the same data and selection scope. Creation tools, recent additions and the setup guide sit beside the list on wide desktops and below it on narrower screens. The More menu jumps to those tools. Status definitions are in Help.
- Cards uses existing product and collection images. The existing gallery, Fast Entry, organization, collection, quotation, customer, Send and buyer workflows retain their own validation and accessibility. Existing save confirmations, record revision checks, selection scopes and buyer consent rules apply.
- Dashboard retains its verified compact metrics, task queue, notes and recent additions. [dashboard.css](../src/styles/dashboard.css) continues to scope its layout.

## Rates register

[RateRegister.tsx](../src/features/pricing/RateRegister.tsx) renders at most 30 matching variants at a time. Search includes product, brand, size, SKU, unit and category or department. All variants and Pending rates are live filters. The desktop table aligns cost, selling rate and MRP. Mobile rows retain the variant identifier, prices, readiness and row actions. Buyer readiness is labelled separately from missing price information.

Selection persists across pages of the same result set. Search and preset changes clear it. **Update rates** covers all matching variants when none are selected. Selecting variants changes the action and limits its scope to those variants. Bulk markup uses the same scope and shows its own selection and preview. Pricing forms page through inputs and review rows while retaining edits and the full reviewed scope. Snapshots and product actions use the existing dialogs. The existing pricing validation, revision verification, rate history and confirmation paths perform all writes.

## Local verification

Use the packaged Worker and its synthetic browser fixture. The Rates regression exercises desktop and touch widths, bounded DOM, cross-page selection, reset when the scope changes, SKU search across pages, bounded markup selection and a persisted change limited to one reviewed variant.

~~~powershell
npm run build:hosted
node --test --test-concurrency=1 tests/browser/rates-register.test.mjs
~~~

Generated evidence stays outside source control under C:\dev\Catalogue-Studio\02-QA-Evidence\20261205-quiet-workspace. The timing benchmark starts at Rates activation and ends on the second animation frame at 1366 × 900 and 390 × 844, using 3,000 synthetic variants and three samples per viewport. It runs on the Dell Chromium fixture. The mobile result is a viewport simulation on the Dell PC. Production deployment requires owner approval.

| Rates measurement | Baseline 3bce115 | Quiet Workspace candidate |
| --- | ---: | ---: |
| Rendered variant rows | 3,000 | 30 |
| Page DOM elements | 99,107 | 1,104 |
| Desktop activation median | 1,740 ms | 31 ms |
| Mobile-width activation median | 1,777 ms | 47 ms |

The candidate timing run preceded the final Products row and setup-guide presentation corrections. This is independent of the older Claude audit and uses a different fixture.
## Earlier Dashboard checkpoint

The existing Dashboard density pilot was verified at application source b303cbb with 154 unit tests, a hosted bundle and nine focused browser tests. Its original evidence remains in 02-QA-Evidence/20261205-dashboard-design-pilot. This earlier checkpoint and the current candidate have separate verification records.
