# Consolidated fast-track release plan

> Historical record. For the verified current release, source of truth, and remaining work, read [CURRENT_STATUS.md](CURRENT_STATUS.md). Do not execute obsolete release instructions.

Owner requested earliest safe live release. Use one integrated candidate from feat/issue8-9-entry; do not redevelop completed work or deploy intermediate obsolete candidates. Keep existing production v0.2.0 (Worker version 10, source 1ede62c5ed67c49550a39e5768bed7aa018818d1) intact until gates pass. Existing v0.2.1 release branch remains preserved at 40440765ead1abdbbea9f4608045ec011b91fb24. The latest committed feature checkpoint e0b3482 contains the completed v0.2.1 changes plus #8/#9/#10; its real isolated acceptance passed on application source 5160640. Post-review corrections are local and must be tested before release.

| Gate | Completion evidence | Status |
| --- | --- | --- |
| G1: Freeze scope and local QA | Only post-review corrections; preserve old folders. Fresh hosted-format build and 143/143 units PASS. Focused buyer photo, buyer revision and TEST handoff browser tests PASS. Structured proposal browser test passed after synchronizing deferred focus and post-reversal input availability; all four cases passed on the same application build. | PASS |
| G2: Candidate checkpoint and real DB QA | Exact 9bf81fa test checkpoint, unchanged f034c9d build, nine migrations, AI receipt/reversal, desktop/mobile real acceptance and disposable cleanup PASS; AWS Linux and Windows stopped. | PASS |
| G3: Production preflight | Owner-approved fresh backup waiver for test data; production migration history, existing record fingerprints, private media metadata and previous Worker verified. No usable new full backup. | PASS WITH WAIVER |
| G4: Release | Three reviewed migrations applied; Worker 11 deployed at 100%; 17 asset hashes and six signed-out API checks PASS. Owner-authenticated live smoke pending. | LIVE |

Release scope: completed workspace/product-entry/AI Exchange features and safe catalogue preview. Synthetic TEST handoff remains explicitly simulated; actual designated-contact WhatsApp handoff, external test-link and live supplier-catalogue workflow are practical follow-up tasks unless owner makes them release-critical. P2 direct ChatGPT adapter, paid/provider AI activation, React Flow, cosmetic enhancements and old workspace cleanup are not release gates. No user data or secrets in Git. No production changes at plan creation.

Stop on actual failed safety gate, document exact cause, fix only the blocker and rerun affected tests; do not repeat passed work gratuitously. Report verified state (developed, tested, deployed) separately.
