# Catalogue Studio v0.2.0-rc.2 — isolated acceptance checkpoint

Date: 2026-12-03. Exact application/test candidate: `34d870e8a5e92ed8c6487731ebaa57cea62be18a` on feat/smart-workspace. This is a locally and real-disposable-stack verified candidate, not a deployed or stable release. The production Worker remains the previously deployed `19a224fcc6b5e3ef56d95db4c33769dca2b01999`, version 9. Main remains `264eb1763c49d9b6f41d4cc24911e2296de6b5f9`.

## Application evidence

- Node 24.16.0 on Dell: 120/120 unit tests, production build, actual local English single-/multi-page raster PDF OCR, cancellation, checksum and conservative labeled-layout proposal with unknown prices; PASS. Earlier PDF embedded-text regression now PASS. No real source files or customer data.
- Full desktop/mobile synthetic browser suite: 34/35 PASS; visual photo-assignment queue button timeout in first full run. Same exact candidate focused rerun PASS (1/1). No code or timeout changes and no claim of a completely green single full suite. Investigate if reproduced.
- Authenticated AI gateway with actual local workerd SQLite durable quota and synthetic upstream responses: PASS. Protected owner/origin/session/consent gates, duplicate reservation, paid-plan refusal, no external model request or workspace mutation.
- OCR is local English candidate text, not arbitrary-layout recognition or verified prices; unsupported/ambiguous layouts require manual review. Full real-document AI inference remains disabled.

## Real isolated database acceptance — PASS

Reused the existing Ubuntu Linux QA EC2 while verified AWS Free Plan was active; no new instance, disk, paid-plan upgrade or changes to other project roles. Used isolated source/archive and pinned CLI, Docker and Chrome. Exact source reconstructed from Git archive and validated against all 205 tracked Git blob SHA-1 IDs and executable modes. The Windows archive had converted 204 LF files to CRLF; the initial migration guard correctly rejected the first migration, and cleanup passed. Reconciled only bytes that matched the exact Git blob hashes after LF restoration; no source or SQL logic edits, exact build PASS.

Runtime: Linux amd64, Node v24.21.0, pinned Supabase CLI v2.111.0 archive SHA-256 `31ee8a152e9c8c8eddae072c6bc7c9119748a96c8cdaf21a6d31c9ce7e62cc18`, Postgres 17.6.1.156 immutable manifest `sha256:665efa7e234a3c324718fd2b7fbbaaaf7263f2565bc2e8fce8555c4def4c4985`. All six tracked migrations applied to the disposable database. Previous run passed every migration and real API gate but root SSM Chrome launch was denied by the sandbox. Corrected execution environment using a temporary wrapper that transferred ownership of only the newly created empty browser profile to the existing non-root ubuntu user; Chrome sandbox remained enabled. Verified non-root Chrome 158.0.8127.107 startup independently. No global group/security changes.

Final invocation of `node scripts/run-supabase-acceptance.mjs --execute-isolated`: exit 0, Real API and browser acceptance: PASS, Disposable cleanup: PASS. Verified:
- immutable database image, special grantees and denied functions; legacy collision and duplicate owner/bucket transactional failures;
- all six migrations, legacy profile/bucket contract, relational rate audit, quote integrity, rollback SQL, MRP/archive guard;
- real Auth users, public signup denial, sign-in/refresh/logout/revocation, unprovisioned and anonymous denial;
- private JPEG SHA-256, storage/tenant isolation, Worker-only writes, concurrent CAS one-winner behavior;
- exact quotation pricing, consent, immutable snapshots, staged media recovery, record cutover and legacy data preservation including customer fields;
- record pagination, relational concurrent rate/record writes (254 ms in isolated fixture, not production performance), buyer allowlist, event privacy and revocation;
- verified recovery/reactivation, branded records, archive and MRP, new owner's first save;
- desktop and mobile Chromium against real packaged Worker and Supabase.
All disposable labeled containers, volumes and networks absent; dedicated temporary source, package cache and QA wrapper removed. Both existing Linux and Windows instances verified stopped. Free Plan remains ACTIVE; reported credit balance may lag usage; no cash-billing receipt is claimed. No hosted database write, migration, production data read or hosted deployment.

## AWS dedicated runtime provisioning

The operator `CatalogueStudio-Operator` and role `CatalogueStudio-Pilot` were created with project tags. Initial trust creation failed due to invalid newly created principal; the incomplete user was rolled back, then staged creation and exact GetUser identity verified before role creation succeeded. All three policy documents validated with zero Access Analyzer findings. Exact trust is the named dedicated IAM user only with MFA required, not root or wildcard. Operator inline policy allows only MFA-protected AssumeRole to this role. Role max session 3600 seconds; scoped runtime policy allows Free Plan read in us-east-1, invocation logging read in ap-south-1 and the two allowlisted Mumbai foundation models plus exact account default project. GetRole/GetRolePolicy/GetUserPolicy readback verified; zero access keys, login profile, MFA devices, operator groups, or managed policies. IAM simulation allowed MFA AssumeRole, approved models and read checks, denied non-MFA, other model, region and IAM admin. Simulation is not actual signed connectivity proof.

No permanent access keys, passwords, session credentials or hosted AWS secret bindings created. Owner-controlled console/MFA enrollment and secure short-lived session delivery still needed; do not paste credentials into chat or repo. Use existing readiness checker before synthetic pilot.

## Release boundaries

- Core local/database acceptance complete for this exact candidate. Full browser timeout disclosed; focused rerun passed.
- Hosted Cloudflare subscription read returned 403. SQLite Durable Objects are documented as available on Workers Free, but account-specific hosted quota/billing acceptance is not established; no hosted quota migration or activation.
- OCR increases packaged Worker to approximately 12.7 MB uncompressed. Hosted size/startup/asset delivery, owner-authenticated live save/reload, current role credentials/actual application-signed connectivity and provider privacy gate remain open.
- No main merge, stable release publication or production deployment in this checkpoint. Keep production rollback intact. Private repository; no GitHub Actions run dispatched or visibility changed.
- Next: owner-controlled MFA enrollment and temporary session, signed read-only readiness check, hosted quota/deployment acceptance with verified billing limits, exact candidate protected smoke and stable release decision.
