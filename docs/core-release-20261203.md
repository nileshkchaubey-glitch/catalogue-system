# Catalogue Studio core v0.2.0

The core application went live on 3 December 2026 at 13:05 IST. The private stable release was published at 13:14 IST. Local English OCR supports single-page and bounded multi-page PDF processing, cancellation, and reviewable, evidence-linked product proposals. Ambiguous prices stay blank. [Live application](https://catalogue-studio.nileshk-chaubey.workers.dev/) · [GitHub release](https://github.com/nileshkchaubey-glitch/catalogue-system/releases/tag/v0.2.0)

| Item | Verified value |
| --- | --- |
| Deployed and tagged source | `1ede62c5ed67c49550a39e5768bed7aa018818d1` |
| Worker bundle SHA-256 | `e405c8a39cd75388aec7eaaf44385e462fffd37633b2b36a15700f8a69d655c1` |
| Active Worker version | 10, `9e4c2486-b43a-4f74-88e0-4015dc0738b4`, 100% traffic |
| Cloudflare deployment | `6c4b1660-e575-4343-adf5-941d647cdb6d` |
| Code rollback | Version 9, `80c9d18c-870c-4631-b872-6bd44d0cfd0f`, source `19a224fcc6b5e3ef56d95db4c33769dca2b01999` |
| Full browser test source | `9cdcbf220e98943e337509c900a38512f124a289` adds a test-only wait for sign-out completion. It uses the exact deployed build above. |
| Real isolated Supabase source | `34d870e8a5e92ed8c6487731ebaa57cea62be18a`, recorded at `342b3011b59bcaa733a6d6b621aeae34ab1a0228` |

## Release checks

- Node 24.16.0 passed 120/120 unit tests and the hosted build. The full synthetic browser suite finished 35/35, including mobile and desktop, OCR, photo assignments, and account switching. The first run on the hosted package passed 34/35 because the account-switch test reloaded before the sign-out response. The corrected test waits for the sign-in form and changes no application code. The production dependency audit reported zero known vulnerabilities.
- `npm run build:hosted` packages the six OCR files as same-origin Cloudflare static assets. The Worker is 3,400,001 bytes uncompressed and about 1.1 MiB gzip in Wrangler's dry run. Cloudflare reported `startup_time_ms: 0` for the staged version. Its current bundle limit is 64 MiB uncompressed. Static serving avoids invoking the script to decode the large OCR payloads. [Worker limits](https://developers.cloudflare.com/workers/platform/limits/) · [Static assets billing](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/)
- Live verification matched all 18 page and asset response bodies to local SHA-256, checked content types and security headers, and confirmed 401 responses for signed-out access to protected data and inference routes. The existing owner browser session loaded the exact deployed app and opened Source Evidence Review. The smoke check submitted no files or writes and captured no customer values.
- The packaging change affects static delivery. The gateway and migrations match the tested candidate. Hosted migration history includes the MRP and archive guard. The deployment inherited all five production bindings. Customer records, Supabase schema, and existing database and media backups were left in place. The Sites/R2 workspace was outside this deployment. The repository stayed private and the prior rc.2 draft still targets the exact isolated candidate. No GitHub Actions run was dispatched. `main` is at `264eb1763c49d9b6f41d4cc24911e2296de6b5f9`.

## Hosted quota and AWS pilot

The owner verified Workers Free in the dashboard. The connected billing API returned 403. The Free plan supports SQLite Durable Objects and stops over-limit operations. Published limits include 100,000 requests, 13,000 GB-seconds, 5 million row reads, and 100,000 row writes per day. Storage limits are 5 GB per account and 1 GB per object. [Durable Objects pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/) · [Durable Objects limits](https://developers.cloudflare.com/durable-objects/platform/limits/)

An isolated, access-controlled Worker exercised the exact quota implementation in hosted SQLite. The check verified one winner for concurrent duplicates, the provider ceiling, completion, owner isolation, persistence across authenticated requests, and unauthenticated denial. Read-back confirmed both the test Worker and its namespace were removed.

Production has no quota binding or AWS session secrets. Cloud AI remains disabled. The Dell readiness check stopped at the missing credential gate before contacting AWS. The owner deferred MFA enrollment and short-lived session setup. Both AWS instances were already verified stopped at the isolated acceptance checkpoint, and this release did not start either instance. No paid upgrade or inference spend was incurred. [Dell AWS setup guide](aws-pilot-dell-setup.md)

## Rollback

If the core deployment must be reverted, assign 100% of traffic to version 9 on the existing `catalogue-studio` Worker. Use a fresh tab to verify the restored release and signed-out protections. This is a Worker code rollback using the existing relational store and bindings. Preserve the current database, media, and backups.
