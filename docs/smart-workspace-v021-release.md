# Catalogue Studio v0.2.1 release preparation

Prepared 3 December 2026. Candidate source is `ef83cd47f15827b9409203fab4bf1ada73dcad00` on `feat/smart-workspace`. Production v0.2.0 is tagged at `1ede62c5ed67c49550a39e5768bed7aa018818d1`. Compare the candidate against that tag for the release scope. GitHub `main` was checked at `264eb1763c49d9b6f41d4cc24911e2296de6b5f9`, so a comparison against main includes earlier release work. [v0.2.0 release record](core-release-20261203.md)

## Owner workflows

- Product grids, rows, the board and the queue use Quick Edit and contextual actions. Copies start as drafts. Archive and restore preserve product IDs and history, and broad archive operations require confirmation.
- Galleries support preview, replacement, cover choice, reorder, confirmed removal and restoration of the previous in-progress gallery. Collection copies are private until explicitly published. Organization supports moving departments, categories within a department, and collection tiles.
- Customer archive keeps the same contact and quotation history and revokes recipient-bound links atomically. Restore keeps consent suspended until the owner records fresh consent. Confirmed quotes remain immutable. Draft copies and filters for active, expired and revoked share activity are owner-only.
- Synced notes require an active provisioned owner and revision-checked saves. Existing device notes stay stored on the original browser and can be copied explicitly. The dashboard supports order, stacked panels, minimized panels, note placement and reset. Motion animates the readiness indicator as it changes and respects reduced-motion preferences.
- Fast Entry, Excel, local OCR, private content-addressed media, buyer projection, rate history and quotation amounts retain their established workflows. Live links carry their prepared snapshots and current access rules.

## Verification

- Hosted-format build and all 124 unit tests passed on Linux at the exact candidate. The QA host verified all 227 tracked files and executable modes against Git before building. The Linux Worker bundle SHA-256 was `be4853a79e74293bcd20ad04d78ee53a94fa2a38ef4dff8693037e3e8c915839`. The production dependency audit found zero known vulnerabilities.
- The full Windows synthetic Chromium regression passed all 43 checks on the same application source, including desktop and touch owner workflows, cross-device notes, archive and restore, gallery, Fast Entry, Excel and OCR. The only later application-candidate commit updates the customer archive SQL migration. Axe checks covered sign-in, products, board, Quick Edit, organization, collection builder, image management, dashboard, rates, customers and Send at desktop and mobile sizes.
- The Windows synthetic benchmark used 10,000 products. The first view rendered 48 cards and the board initially rendered 12 cards in its active lane. Search took 39 ms and the board opened in 71 ms on that run.
- Real isolated Supabase passed at the exact candidate on the existing AWS Linux QA machine. All eight migrations applied on the pinned runtime. Real Auth, private Storage, revision conflicts, price and quote integrity, note ownership, atomic customer link revocation and rollback/reactivation passed. Chromium passed on desktop and mobile against the real stack, and disposable Supabase cleanup passed. The dedicated QA files were removed. AWS reported the Linux QA instance stopped and the Free Plan active after testing.
- An intermediate archive guard blocked valid record reactivation. The final migration blocks removal of archive metadata while permitting the repository's internal state changes. The passing real acceptance run exercises both the rejected legacy write and successful reactivation.

## Release sequence

1. Review the exact candidate and its [action audit](smart-workspace-action-audit.md). Confirm the production identity, Free plan and current deployed version. Verify protected workspace and media backups independently and retain the rollback Worker revision.
2. With approval for this exact source, compare hosted migration history against the reviewed bytes. Rehearse deploying the two additive migrations in filename order. `20261203084736_catalogue_private_notes.sql` adds the private notes table and owner-scoped functions. `20261203090000_customer_archive_shares.sql` adds archived contact consent and link revocation enforcement. Use the existing write capability and the existing owner/session configuration.
3. Review the hosted-format Worker package and its binding set. Apply approved migrations before deploying the approved Worker. The database migrations, deployment, any change to main, and release publication have separate approval gates.
4. Run an owner-assisted smoke check on desktop and mobile after deployment. Verify owner sign-in, protected data loading, normal catalogue search, gallery reads, quote history, and access to notes. Use the approved owner workflow for any intended write.
5. To roll back the Worker, pause writes first and switch to the recorded previous version. Keep the additive schema, note rows, archived contacts, revoked links, and private drafts in place. The previous interface predates these actions. Reconcile any writes before reactivation, and preserve database and media backups. [Existing restore and rollback procedure](release-handover.md)
6. Keep AWS AI activation in its own approval and verification process. Local OCR and the core workspace operate independently of the AI pilot.
