# Catalogue Studio v0.2.0-rc.1 — entry release candidate

Deployed to the existing production Worker on 3 December 2026 for the owner's entry workflow. This is a release candidate, not a claim that all automatic AI or hosted acceptance gates are complete.

- Exact deployed source: cfdce92abe218ed25dd28dde733c70694969e6b5 (feat/smart-workspace).
- Worker version: 9666d6dd-19c3-4273-be3e-ed68e0ba8b76; deployment: 6bc0b023-6b35-4acf-a82f-de7bcd064cf3, 100% traffic.
- Bundle SHA-256: 07eae824c2c900d0997e2be02d691a36ad4d878cf4644873b052102e547b9ef3.
- Prior rollback version: d1f8aba4-b1a3-418c-b329-300a7528fa3f.
- On Dell Node 26: 112/112 unit tests and 34/34 browser tests passed at 7e136f5; final build-only Vite change passed production build and 11/11 focused browser tests. React runtime split removed the main chunk warning (503.56 KB to 313.13 KB).
- Production HTTP smoke: homepage plus all 8 built assets returned 200 and exactly matched local SHA-256; signed-out session/workspace/buyer/photos/AI-provider endpoints returned 401.
- Existing hosted database and five Worker bindings retained, no schema migration, data reset, data backup, or new paid resources performed during this release.
- Manual entry, reviewed Excel import, photo handling, collections, rates, local PDF inspection and manual AI-assisted proposal review are included. Automatic external inference is disabled: dedicated scoped runtime identity, durable hosted AI quota, actual application-signed provider connectivity, automatic PDF/OCR and real-provider privacy verification remain pending. No inference spend was incurred during this release.
- Remaining acceptance: owner-authenticated live create/save/reload smoke, latest isolated real database acceptance and Node 24 LTS verification. Main remains unchanged; do not describe this as a fully completed final release.

Live URL: https://catalogue-studio.nileshk-chaubey.workers.dev/
