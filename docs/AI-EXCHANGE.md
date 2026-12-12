# AI Exchange proposal contract

Open **AI Exchange** in the product import dialog. Export selected context and review it before sharing with your choice of assistant. Paste or upload the returned JSON. Select the operations to apply. Apply requires an already active record-backed workspace. The Excel, guided TSV and checksum-based source review workflows are available in their existing entry points.

This example is synthetic. Copy the revision from your context, choose a fresh lowercase UUID for the proposal, and use exact names and IDs from the context when targeting an existing record.

```json
{
  "schemaVersion": 1,
  "kind": "catalogue-ai-proposal",
  "proposalId": "20000000-0000-4000-8000-000000000001",
  "workspaceRevision": "10000000-0000-4000-8000-000000000001",
  "operations": [
    {
      "id": "Bowl1",
      "type": "create-family",
      "fields": {
        "name": {"value": "Synthetic Bowl", "evidence": [{"url": "https://supplier.example.invalid/catalogue", "page": "4", "date": "2026-12-01"}]},
        "category": {"value": "Paper plates and bowls", "evidence": [{"url": null, "page": "4", "date": null}]},
        "size": {"value": "250 ml", "evidence": [{"url": null, "page": "4", "date": null}]},
        "brand": {"value": null, "evidence": []},
        "unit": {"value": "Pack", "evidence": [{"url": null, "page": "4", "date": null}]}
      }
    }
  ]
}
```

| Operation | Exact field keys | Target |
| --- | --- | --- |
| `create-department` | `name`, `firstCategory` | Private taxonomy |
| `map-department` | `alias`, `department` | Canonical department |
| `create-category` | `name`, `department` | Existing or earlier proposed department |
| `map-category` | `alias`, `category` | Canonical category |
| `create-family` | `name`, `category`, `size`, `brand`, `unit` | New family and initial Draft size |
| `add-variant` | `size`, `brand`, `unit` | `familyId` |
| `update-variant` | `size`, `brand`, `unit` | `familyId` and `variantId` |
| `reclassify` | `category` | `familyId` |
| `assign-collection`, `remove-collection` | `collection` | `familyId` |
| `normalize-name` | `name` | `familyId` |
| `flag` | `reason` | `familyId` |

Use 1–400 operations and at most 480 KB of UTF-8 JSON. Operation IDs are unique, case-sensitive, alphanumeric and up to 24 characters. Reference a family created earlier in the same batch with `@Bowl1` in `familyId`. The same syntax in `variantId` addresses the initial or added variant. Mappings apply within the batch and remain visible in its audit evidence.

Use `null` for unknowns. On update an unknown preserves the existing value. New drafts use blank rates and media. Include up to three evidence entries per field with a catalogue page or durable HTTPS URL and optional ISO date. Evidence URLs must omit credentials, query strings and fragments. For a private or temporary source, use a page reference and set `url` to `null`. The app stores eligible locators as evidence for owner review and performs no automatic fetch.

Selling units are Piece, Pack, Box, Carton, Roll and Set. Flags accept `possible duplicate` and `missing name`, `missing category`, `missing brand`, `missing size`, `missing unit`, `missing photo` or `missing rate`. Mixed and Ready families, record ID reuse, duplicate names within a category, duplicate brand and size, and changes to the unit of a priced or historically priced variant require direct owner review.

## Audit, reversal and release gate

The Worker validates new applications against the active owner's current records. The protected database command uses revision CAS and records private review evidence and inverse changes in the same transaction as the catalogue write. Saved evidence includes the product name, category and resolved product and variant IDs where applicable. Older evidence still displays the details it recorded.

When an apply response is lost, use **Check previous application** with the retained proposal and selection. After a full browser reload, reopen the original JSON, choose **Find previous receipt**, and select the exact submitted operation IDs. The server compares the complete proposal and selected ID set with the owner's stored receipt. The lookup can report absent, conflicting, applied or reversed and performs no catalogue write. Keep the original JSON and selection privately if you need to resume after a reload. The app holds the in-progress submission in memory.

An initial reversal requires the applied revision to still be current. Created records move to the recoverable archive. Retrying the same completed reversal with the original applied revision returns the stored receipt even after a later write. A different revision conflicts. If reversal removed a taxonomy entry, recreate the appropriate taxonomy before restoring its archived draft. If another write occurred before reversal, use the saved evidence for manual reconciliation.

Before release, apply `20261203123000_catalogue_ai_exchange.sql` in filename order on the approved pinned disposable Supabase stack. Use `node scripts/run-supabase-acceptance.mjs --check` to verify prerequisites. After coordinator approval of the runtime and cost, use `node scripts/run-supabase-acceptance.mjs --execute-isolated`. The relational acceptance case covers concurrent replay, owner scope, stale rejection, atomic application, buyer projection, private evidence and reversal. Review desktop and touch interactions and the database capability boundary in the same gate. Hosted migration and deployment each require separate approval.

## P2 connector feasibility

A future integration can request `export_catalogue_context` with an explicit owner selection, `validate_catalogue_proposal` against that revision, or `submit_catalogue_proposal_for_review` into an owner-private inbox. Each tool would have owner and workspace scope, expiring authorization, revocation and size limits. The application owns the preview, selection and transaction. The integration contract contains no write capability, private media access, raw workspace read, link preparation or message operation.

Current plan eligibility, connector scopes, registration, approval and data retention require a separate verification using current official documentation. This branch uses a manual JSON workflow.


## Guided instructions - 2026-12-04

Development only; live Worker 12 unchanged. Source: a3cdc4f03f950c2670f1dbb55f78822ff04acdb3 on feat/ai-exchange-guidance, based on b33e1c0. The context preview now offers Copy AI instructions, Open ChatGPT, a manually selectable combined prompt, and the original copy/download context actions. Changing selection or revision invalidates the prepared context and its prompt. The helper appends only the existing allowlisted preview, includes the supported proposal operations and evidence contract, preserves unknowns, and tells the assistant not to fabricate unsupported records or prices. No additional network request, server/database contract, provider, paid API, or buyer-side behavior changed.

Dell QA (Node 24.16.0, existing dependencies): focused units 8/8 PASS; full units 146/146 PASS; strict TypeScript PASS; Vite plus hosted bundle PASS; browser ai-exchange-context and ai-proposal-review 2/2 PASS on desktop and 390px mobile. Browser checks include equality of the reviewed context and prompt payload, mocked clipboard copy, selection invalidation, private proposal review, replay and reversal. No real supplier content, actual external clipboard transfer, ChatGPT response or live import was tested. No fresh production backup or deployment authorization assumed.

Next: choose a real supplier source, prepare a small evidence-backed JSON proposal against a disposable workspace, validate and review; identify unsupported supplier fields separately. Do not commit supplier records or real owner context to Git. Owner approval required before a real import or release. The existing structured proposal v1 does not accept media, packing quantities or prices; these stay in their separate reviewed entry workflows.
