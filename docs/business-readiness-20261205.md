# Catalogue Studio business readiness

Base checkpoint: 9c5924294507290ca1c58c02613c153aeafbcdd1.

## Workflows completed

- Product variants carry SKU, Items per Pack and Packs per Carton through Fast Entry paste and Excel. The editor, new entry and workbook import use the same catalogue SKU assignment check. Unchanged cross-product SKU duplicates and atomic edits that move a SKU between variants remain editable.
- Excel can review up to 2,000 changed variant rows from a workbook containing up to 20,000 rows. It shows source row numbers, the changed values and whether the row adds a product or a size. Legacy headers still import. Text SKUs retain leading zeros and blank optional columns keep saved values.
- Rates can update MRP while the selling rate is pending. Clearing a saved selling rate requires confirmation and keeps rate history. Editing a size returns the current draft to unverified state until reviewed. Removing the last effective photo returns the affected size to Draft.
- A Products selection can open the collection builder with its whole products already selected. The operator reviews membership, Ready sizes and the link before preparing it. Customer buying lists can add Ready matches across the current filter while retaining exact variant IDs, the list limit and the existing preview and consent checks.

## Audit coverage

| Surface | Local evidence |
| --- | --- |
| Sign-in, logout, owner isolation, refresh and Help | Packaged Worker and browser workflows, sign-in and Help accessibility, stale write guards |
| Dashboard, Products List/Cards/Board, departments and organization | Work queue and shortcuts, private notes, view/selection persistence, catalogue scale, taxonomy changes and protected archives |
| Fast Entry, Edit, packing, brand and photos | Save and recovery, canonical names, variant identity, variant photos, gallery reorder and recovery, photo assignment and last-photo safety |
| Rates, bulk pricing and Snapshot | 3,000-variant pagination and scope, private MRP and markup history, individual rate correction and local PNG rendering |
| Catalogue Excel, paste, PDF and AI Exchange | Real workbook read/write, 2,501-row round trip, changed rows and legacy import, private evidence review and existing local OCR |
| Collections, private drafts and organization | Preselected builder, drag and touch ordering, Ready-only preview, explicit publication and archive/restore |
| Customers, import, buying lists, history and quotations | Spreadsheet contact review, consent defaults, exact selected variants, quote immutability and draft copies |
| Send, buyer pages, prepared links and TEST handoff | Scoped snapshots, photo opt-in, expiry, revocation, consent changes, guest projection and simulated recipient review |
| Workspace tools, optional providers and recovery | Catalogue health, photo management, bulk collection/archives, local evidence and disabled provider boundaries |

## Scope of release evidence

The Dell tests use generated catalogue data on a loopback packaged Worker with synthetic services. Previously verified migrations and backend acceptance remain recorded under their original commits. The candidate changes frontend logic and documentation with existing write and sharing contracts. Production, physical-device acceptance and live delivery require separate evidence. No new packages or AWS resources are needed for this candidate.

## Verification

- Node 24.22.0 strict TypeScript and hosted-format build passed.
- All 159 unit tests and 60 packaged browser checks passed on the final application build. A separate customer import and priced PNG Snapshot smoke passed at 1366 × 900 and 390 × 844. The smoke verified deferred contact writes, consent defaulting off, generated PNG output and exclusion of private costs from the image.
- The full browser run included the 3,000-variant Rates regression and a 10,000-product fixture. The latter recorded 46 ms search and 69 ms board activation on Dell.
- Logs and synthetic screenshots are under 02-QA-Evidence/20261205-business-readiness on Dell. The existing local-only synthetic launcher experiment remains outside the commits, with the browser fixture's default ephemeral port behavior used during QA.
