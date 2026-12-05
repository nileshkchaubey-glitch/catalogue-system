# Catalogue Studio owner quality gate

Reviewed on 2026-12-06 IST. The starting checkpoint was ad8c5005178d25287a92a8b64456c2a158d91b57. [Owner quality gate](https://github.com/nileshkchaubey-glitch/catalogue-system/issues/8#issuecomment-7444280649)

## Catalogue workflow

From Collections, open the builder and use **Take photo**, **Choose photos**, or **Photo library**. The regular Fast Product Entry form opens inside the builder. Save a product draft to stage it in the collection selection. Keep the collection name, existing products, order and filters while entering photos. The collection is written when the operator saves it.

The private photo picker reads the existing owner-scoped library in pages. An existing photo can be selected by reference without a new upload. Pending entries can be resumed from the builder, Products or Dashboard on the same browser and account. The product save keeps the shared validation, named confirmation, duplicate name and SKU checks, and revision protection. Draft sizes stay outside links and the buyer preview.

## Visual comparison

The references build on the accepted Quiet Workspace list, Visual Commerce product imagery, dense Rates register and owner-provided mobile photo entry references. The existing XL Traders branding, Segoe UI fallback, Indigo controls and status colors guided the refinements. The source audit and previous mobile evidence remain available. [Form inventory](photo-entry-form-audit-20261205.md) · [Previous mobile checkpoints](CURRENT_STATUS.md)

Local reference specimens in Dell's 02-QA-Evidence/20261206-owner-quality-gate folder use the same text, font stack, viewport and state as the corresponding candidate capture. The intake strip has an inline desktop row and a two-by-two touch layout. The collection home uses one 56px cover for an empty collection and up to four saved images per populated cover. The builder review shows two Ready sizes alongside a sticky save footer. Send shows the full chosen collection name and displays the save notice in the page.

| Viewport | Intake reference / running app | Four action targets |
| --- | --- | --- |
| 320 × 700 | 292 × 181px / 292 × 181px | 44px high |
| 390 × 844 | 362 × 162px / 362 × 162px | 44px high |
| 1366 × 900 | 939 × 70px / 939 × 70px | 44px high |

Intake label font, heading size, surface color and rounded action bounds matched at all three sizes. Review also covered long product and collection names, multiple variants, image fit, empty library and collection, loading, retry, Draft badges, invalid-name focus, sticky footer and child-dialog focus restoration. The first rendered review exposed wrapped 320px footer labels, repeated empty cover tiles, and a save notification covering Send actions. The candidate corrected these. The visual evidence is a scoped comparison of the updated UI and the surrounding running screens.

## Screen acceptance

| Surface | Status and evidence |
| --- | --- |
| Sign-in, Dashboard, Help and navigation | Accepted at earlier checkpoints. Local sign-in, navigation, onboarding and keyboard More actions verified in the focused runs. |
| Products list, cards, board, categories and filters | Accepted Quiet Workspace design. List and cards reviewed again with the same synthetic product photos and long names at 320px, 390px and desktop. Filtering and draft and readiness cues exercised. |
| Collection home, builder and private collection drafts | Changed. Verified real-photo covers, compact empty covers, nested camera/gallery/private library, retained selections and order, explicit save, validation focus, private copy and publish, and Ready-only review. |
| Mobile photo entry, normal Fast Entry, Edit and variants | Accepted mobile layouts with extended collection entry. Verified picker-to-form handoff, safe Save & Next, photo assignment and recovery, packing, variant and price fields, and same-browser resume. |
| Rates and bulk pricing | Accepted desktop register and mobile layout. Reviewed Pending rates with long names and SKU context. Scoped review at 3,000 variants verified. Previous rate and markup audit retained. |
| Buyer preview, Send and prepared-link activity | Changed Send selection summary and save notice. Checked Ready-only membership and order, optional photos, expiry, consent paths and private field exclusion. Local designated TEST handoff covers destination review and stale state. |
| Customers, buying lists, import, quotation edit and history | Accepted forms and contracts. Reused business-readiness evidence and reran archive, quote draft recovery, consent and selected-catalogue regressions. |
| Taxonomy, image manager, Excel, local evidence, Snapshot and recovery | Accepted at earlier checkpoints. Current regression covers organization, private media, catalogue tools and reviewed AI import. Native integrations and optional providers remain outside this UI increment. |

## Release evidence

- Application source: 406a8167fa36285c6a816202f0233df92b69a75a. Dell Node 24.22.0 strict TypeScript and hosted-format build passed. Final Worker bundle: 3,713,244 bytes, SHA-256 ae0cec541fb2c13d26149f46901ee6db816a42380c2fa2607db7968564d4bf6b.
- Unit suite: 159/159. Focused packaged browser suite: 30/30 on the build before the last preview-padding and collection-count wording corrections. The final build passed 5/5 scoped collection regression checks, including all three intake viewports. The exact final build provided the reference comparison and 21 visual survey captures. The automated accessibility checks covered desktop and touch workspace views and nested photo and library states.
- Open index.html in Dell's 02-QA-Evidence/20261206-owner-quality-gate folder to review the reference and running screenshots, comparison measurements and test logs. The recorded 320px Send capture requires scrolling to bring both action buttons fully into view. The actions remain reachable above the bottom navigation.
- The normal collection save writes membership and order. If the editor is closed and unsaved collection changes are discarded, separately saved product drafts remain available in Products. The photo queue persists in its existing browser and owner scope.

Verification uses the packaged Worker with synthetic services. The product imagery comes from the earlier Work pilot. The library error and empty responses were simulated locally in the browser; retry and saved-photo selection exercised the real local request path.

Physical Android camera, gallery, soft keyboard and foreground/background behavior remain pending. Browser emulation verifies capture attributes and file handoff. Hosted acceptance and owner deployment approval remain separate gates.
