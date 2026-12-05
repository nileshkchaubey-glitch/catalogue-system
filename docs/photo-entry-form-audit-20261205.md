# Photo entry and form usability audit

Reviewed on 2026-12-05 IST. Branch baseline: d586ff004175ded0005b4eff87ab060eeafaca00. Verified application source: 3e229f3d4d5a899b066a39bc67b6a261e78ce1f7.

## Operator workflow

1. Open **Take photo** or **Choose photos** from Products or Dashboard. A selected photo opens the existing Fast Product Entry form with a thumbnail beside the name. Add category, brand, size, selling unit, verified packing and optional prices in that form.
2. Open **Photo queue and assignments** to connect another photo to the open product’s shared gallery or to a particular size. Unassigned photos begin as separate entries. Use the thumbnail strip to open an unfinished entry. Manage each photo to move it, replace it or retry a failed upload. A bad replacement leaves the prior photo in place.
3. **Save Draft** confirms and saves the product privately. **Save & Next** confirms, saves and opens the next pending product. **Skip for now** moves the current group to the end. Opt in to carry category, first brand and selling unit to fresh entries. Previously entered drafts keep their values.
4. Use **Pause photo entry** and then **More → Resume photo entry** on Products to continue in the same browser and account. The queue stores up to 24 unfinished photos. Keep browser site data while work is in progress. An interrupted photo that had yet to finish preparation can be selected again.

The queue uses browser storage for unfinished photos, assignments and fields. It uses an exclusive browser lock where available and checks the stored revision before writing. Saving uses existing product validation, named confirmation, private content-addressed photo uploads and the workspace revision. A stable product ID reconciles an accepted save after the browser loses the response. Files are prepared and uploaded one at a time. The queue uses small thumbnails and encodes gallery images at up to 1,600 px on the long edge. Compression steps down only when the result exceeds the target size. Saved entries release the full local image copies.

## Form and dialog audit

Reviewed each workspace dialog route and its nested forms against field order, required and optional labels, validation, number of actions, scroll and focus behavior, touch targets and protection during save or exit. The previous [business readiness run](business-readiness-20261205.md) supplies regression evidence for similar flows outside this change. The browser run below exercises the changed flow and adjacent forms against the packaged local Worker.

| Form or dialog | Review |
| --- | --- |
| Sign-in, shared dialog, confirmations and Help | Credential fields have browser autocomplete, labelled controls and visible errors. Shared modal behavior traps focus, restores it to the opener, and treats Escape as one step back where a nested review is open. Confirmations give Cancel first focus. |
| New, Edit, Duplicate and Mark Ready product | Name and taxonomy are grouped before size details. Required fields reveal feedback after interaction or Save. Pricing is optional for a draft. Warning and confirmation gates still protect Ready. The photo entry path removes the duplicate unit selector, shortens pricing guidance, keeps Save actions visible and places upload errors next to those actions. |
| Brand gallery, variant photos, gallery preview and image manager | The existing editor retains inherited photos and explicit overrides. Full-gallery editing keeps preview, ordering, removal confirmation and keyboard alternatives. The photo intake queue shows status and allows assignment and recovery before write. Assigned variant thumbnails show in the size rows. |
| Rate, rate register and bulk markup | Unit and rate basis are shown. Matrix and review paginate at 30 variants. MRP remains optional. Entering a new value, reviewing changes and confirming are explicit. Single-rate clearing keeps a separate confirmation. |
| Catalogue Excel, pasted rows, AI Exchange, evidence, PDF and provider controls | File or paste, review, back and confirm remain separate, with row-level feedback and review pagination. Spreadsheet review is denser than entry at phone width. Source attachments and provider settings stay behind existing opt-in and review controls. |
| Taxonomy, archive and restore, bulk collection assignment and catalogue health | Inputs and previews name the affected scope. Nested actions preserve the pending-work guard. Health is read-only until opening the corresponding editor. |
| Collection create, edit, duplicate, publish and buyer preview | Name comes before selection and order. Preview shows Ready eligibility. Ordering supports keyboard alternatives to drag. Publishing retains explicit approval within the workflow. |
| Customer create, edit, import, archive, restore, buying list and product history | Contacts and consent are separate. Import has a review step. Buying lists show exact selected variants and unavailable items. History is read-only. Archive and restore now expose the same busy state as other workspace forms so dialog dismissal respects the operation. |
| Quotation edit, preview and confirm | Quantity and rate override are labelled for each variant and use suitable phone keyboard hints. Review leads to an explicit, revision-protected quote confirmation. Confirmed history remains immutable. |
| Send, share activity, TEST handoff, buyer catalogue and product Snapshot | Link preparation keeps recipient, scope, expiry, photo opt-in and consent checks. TEST reviews the masked destination. Buyer views expose search and optional selections within the saved projection. Snapshot selects a verified size and renders without writing catalogue data. |

## Verification scope

- Dell Node 24.22.0 strict TypeScript and hosted-format build passed. The unit suite passed 159 checks. Browser verification passed five photo-entry scenarios, nine related regressions on the same application build, and one targeted customer archive and quotation recovery scenario. The photo-entry suite was rerun after the harness was corrected to wait for queue storage and to use the signed-in profile ID for its tab-lock test.
- Browser evidence: synthetic rear-camera input handoff, one-photo gallery entry, private upload and reload, bulk grouping and variant assignment, queued preview, skip, reorder, replacement, retry, browser reload recovery, defaults, tab lock and lost-response reconciliation.
- Viewports: 1366 px desktop and 320 px/390 px Chromium touch emulation. Includes overflow and sticky-action checks, keyboard navigation and an automated axe spot check. Screenshots and test logs are in Dell's 02-QA-Evidence/20261205-photo-entry folder.
- The camera test checks the outward-facing capture hint and exercises the actual file handoff with a generated image. Native Android camera, gallery, keyboard and background/eviction behavior need physical-device verification. No phone was attached during QA. Browser capability reference: [HTML capture](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Attributes/capture).
- The packaged Worker exercised existing API and private photo paths against synthetic services. Production, hosted storage and customer delivery were outside this run. The candidate needs no new dependencies or services.
