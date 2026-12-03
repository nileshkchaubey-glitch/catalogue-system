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

Use `null` for unknowns. On update an unknown preserves the existing value. New drafts use blank rates and media. Include up to three evidence entries per field with a catalogue page or HTTPS URL and optional ISO date. A source locator is a claim for the owner to review.

Selling units are Piece, Pack, Box, Carton, Roll and Set. Flags accept `possible duplicate` and `missing name`, `missing category`, `missing brand`, `missing size`, `missing unit`, `missing photo` or `missing rate`. Mixed and Ready families, record ID reuse, duplicate names within a category, duplicate brand and size, and changes to the unit of a priced or historically priced variant require direct owner review.

## Audit, reversal and release gate

The Worker validates the selected operations against the active owner's records. The protected database command uses revision CAS and records private review evidence and inverse changes in the same transaction as the catalogue write. Identical request retries return the existing receipt. A reused proposal ID with different content conflicts. The UI lists the 30 latest batches and lets the owner review their selected field evidence.

Reversal requires the exact applied revision. Created records move to the recoverable archive. If reversal removed a taxonomy entry, recreate the appropriate taxonomy before restoring its archived draft. After an intervening write, use the saved evidence for manual reconciliation.

Before release, apply `20261203123000_catalogue_ai_exchange.sql` in filename order on the approved pinned disposable Supabase stack. Use `node scripts/run-supabase-acceptance.mjs --check` to verify prerequisites. After coordinator approval of the runtime and cost, use `node scripts/run-supabase-acceptance.mjs --execute-isolated`. The relational acceptance case covers concurrent replay, owner scope, stale rejection, atomic application, buyer projection, private evidence and reversal. Review desktop and touch interactions and the database capability boundary in the same gate. Hosted migration and deployment each require separate approval.

## P2 connector feasibility

A future integration can request `export_catalogue_context` with an explicit owner selection, `validate_catalogue_proposal` against that revision, or `submit_catalogue_proposal_for_review` into an owner-private inbox. Each tool would have owner and workspace scope, expiring authorization, revocation and size limits. The application owns the preview, selection and transaction. The integration contract contains no write capability, private media access, raw workspace read, link preparation or message operation.

Current plan eligibility, connector scopes, registration, approval and data retention require a separate verification using current official documentation. This branch uses a manual JSON workflow.
