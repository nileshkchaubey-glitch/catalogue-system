# Failed size-photo saves

The product editor keeps selected files in memory until Save. A failed save can leave an immutable JPEG in private Storage. Retry in the same editor first. A successful retry clears its receipt. Discard releases previews and keeps previously saved references. The browser never removes stored bytes.

## Read-only review

1. After the editor is closed, obtain the JSON array from the affected profile's local storage key `catalogue:failed-size-uploads:<profileId>`. Keep the file private, outside Git. Only newly created objects have receipts. Lost responses and missing receipts are **not** grounds for deletion.
2. Use a trusted operator machine with Node 24, PostgreSQL `psql` and an independently verified read-only connection to the correct Supabase primary. Keep credentials out of commands, reports and the app. The account must see all application records and Storage metadata. Restricted visibility stops the scan.
3. Run `node scripts/cleanup-size-photos.mjs <private-receipts.json>`. This command only reports receipt indexes, holds and review fingerprints. There is no CLI delete switch.
4. Keep every hold. A review result is a candidate for investigation only. It is not evidence that no editor still relies on the photo.

Each digest uses a read-only, repeatable-read inventory across tables and materialized views in `public` and `catalog*` schemas. The check searches nested keys, values, archives, previous documents, drafts, quote snapshots, recovery rows, imports and share payloads including expired or revoked shares. It resolves the business profile to the owner and checks private bucket, unique path, owner, object ID and timestamps. It holds duplicate hashes, ambiguous identities, new or recently changed objects, and objects less than seven days old. The waiting period alone does not exclude active saves.

## Removal stays offline

No maintenance lock is provided by the app. **Leave files in place unless a trusted operator can enforce the following conditions.** The script exports `removeReviewed(receipts, reportRow, maintenance)` for an isolated maintenance runner. It is intentionally unavailable from the app and ordinary CLI.

- Get separate owner approval for the exact dry-run fingerprint and confirm the original failed attempt was abandoned. Bind both the database connection and the Supabase Storage client to the same verified project.
- `maintenance.withExclusiveWriters(callback)` must externally prevent new writes across all tabs, devices, Workers, direct clients and import jobs, drain existing operations and retain exclusivity through the API response. Do not substitute a timer, a local flag or a revision check. Unreachable devices or unknown writers block removal.
- The callback receives the verified `profileId`, `ownerId`, `privateBucket`, approved fingerprint in `approved`, zero `activeSaves`, `drained` and `complete` evidence, a `stillExclusive()` check, and an authorized Supabase `storage` client. The optional `psql` test double is for synthetic tests only.
- Supply `references` with arrays of lowercase SHA-256 hex digests for `saved`, `archived`, `quotes`, `shares`, `recovery`, `inFlight` and `other`. Include all external or encoded sources outside the SQL text scan, offline backups, staged restores, local retry queues, other receipts and all devices. Unknown or incomplete coverage means stop.
- Under the fence, the runner must review the current receipt list. The module checks external digests, repeats the SQL inventory and checks the same fingerprint, then calls the Supabase Storage API for exactly one owner path. If the response is uncertain, keep the fence in place while reconciling the outcome. Do a new dry run before any further action.

Do not change bucket policies, grant deletion to the app or modify Storage metadata directly. No database migration is needed.
