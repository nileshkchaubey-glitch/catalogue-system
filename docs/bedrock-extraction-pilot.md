# Bedrock extraction pilot — 2026-12-02

## Actual AWS evidence

- Account plan ACTIVE / FREE, $84.242966 in remaining account-wide credits, expiration 2027-01-17. Recheck at runtime; credit balance can lag consumption. No upgrade or new resources.
- Mumbai ap-south-1: Ministral 8B and Qwen3 VL 235B availability/authorization verified.
- Synthetic image only: two product labels, one missing purchase price. Initial connector Converse requests returned image decoding errors; native InvokeModel with JSON/base64 succeeded for both.
- Both models returned all 10 expected fields correctly (including missing price as null). Ministral: 397 input, 112 output tokens; fenced JSON. Qwen: 295 input, 85 output; raw JSON. Small clean image only, not a real-document or evidence quality benchmark.
- AWS pricing Mumbai: Ministral $0.18/$0.18 and Qwen $0.62/$3.13 per million input/output tokens respectively. Approximate successful request costs $0.00009162 and $0.00044895; not actual billing records. https://aws.amazon.com/bedrock/pricing/
- Default pilot model Ministral, advanced Qwen explicit choice only. No automatic fallback calls.

## Implemented contract, NOT a live integration

server/bedrock-extraction.mjs prepares bounded single-image JSON requests for the allowlisted models, derives the source checksum on the server, validates response shape and source locator claims, preserves nulls, omits invented confidence, and produces the existing ExtractionProposalV1 with usage estimates. The module never calls AWS or writes catalogue data. PNG/JPEG original image only, 1 MiB, 4 MP, 3000px max side, 10 products, 30 variants, 2048 output tokens. File headers are preliminary checks, not full decoder validation. Model may omit rows or misread source: user review remains mandatory. The tested live responses were simple five-field extraction, not the richer proposal contract; that contract is unit-tested with fixtures.

## Deployment gates

1. Authenticated owner-only same-origin endpoint, explicit consent to send each selected source to AWS; no buyer access. Never log source contents or credentials.
2. Scoped server-side AWS identity (prefer short-lived credentials and narrowly scoped IAM); no browser key, no Codex login reuse. Keep runtime in Mumbai. Determine eligible account/free credit usage and verify plan in backend; deny paid, expired, stale or low credit state. Free plan status check is not a reservation or billing guarantee.
3. Durable atomic per-owner/global quota and request idempotency; reserve budget before invocation, fixed model/token/image bounds, no automatic retries, audit usage without private source. No in-memory/client-only rate limit presented as a hard cap. Verify data retention/invocation logging and provider terms before real supplier files.
4. Validate original images with safe decoding; PDF requires a separate bounded page rendering path with actual source/page locators and original-file checksum; Excel already uses existing local import. Keep manual ChatGPT/TSV fallback when credits expire or API is unavailable.
5. Test actual structured outputs on multiple synthetic layouts; verify permissions, quota exhaustion, stale responses, unknown fields, explicit approval, and full regression. No automatic publication or rate changes.

References: https://docs.aws.amazon.com/bedrock/latest/userguide/model-card-mistral-ai-ministral-3-8b.html ; https://docs.aws.amazon.com/bedrock/latest/userguide/model-card-qwen-qwen3-vl-235b-a22b.html ; https://aws.amazon.com/free/free-tier-faqs/
