# Advanced catalogue release safety

Candidate only. Do not apply the new migration or deploy until the exact pinned
Supabase gate passes and the owner approves the release. Production v0.1.0
remains the rollback baseline for legacy-compatible data only.

The additive migration `20261201031304_mrp_archive_guard.sql` validates active and archived
MRP records, preserves MRP history independently of selling-price history, and
records committed MRP changes in the private owner-scoped audit ledger. It does
not grant clients direct access. Existing MRP histories, if any, are validated;
historical audit timestamps are not fabricated.

An archived branded variant is restored as Draft with the same ID, prices,
history and other fields. Full product restoration uses its original archive
batch. Review the current brand photos and availability before marking Ready.

The old v0.1.0 Worker is not a compatible write target once MRP or brand fields
exist. A database guard refuses legacy-store deactivation if advanced fields
exist in any record (including archived data and saved entry recovery). The
old rollback RPC remains available for compatible records. Do not remove the
guard, strip fields, or delete records to force a downgrade.

Release recovery must keep the relational store and use a known compatible
Worker artifact, or pause writes and restore a verified private database/media
backup in an isolated rehearsal before a separately authorized recovery. A
previous compatible advanced Worker is not yet established; until then use
fail-closed maintenance and a tested forward fix. The guard does not itself
make the old Worker compatible, and does not prevent an operator from choosing
the wrong Worker version. Verify the exact artifact and schema before switching
traffic. No hosted changes are included in this checkpoint.
