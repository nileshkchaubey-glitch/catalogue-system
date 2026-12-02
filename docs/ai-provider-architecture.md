# Multi-provider AI extraction architecture — 2026-12-03

Status: common server-side gateway and request/response adapters implemented and unit-tested. No deployed endpoint, keys, database changes or new live requests.

## Provider profiles

Profiles are server-owned and disabled until the corresponding credentials, model access, data policy and allowance have been verified. The owner-facing future settings screen selects a profile ID rather than supplying arbitrary URLs or model names with each request. Existing manual TSV / evidence review stays available. Model identifiers below are examples, not proof of entitlement.

| Provider | Example model | API shape |
| --- | --- | --- |
| AWS Bedrock | mistral.ministral-3-8b-instruct | InvokeModel JSON |
| AWS Bedrock advanced | qwen.qwen3-vl-235b-a22b | InvokeModel JSON |
| Google Gemini | gemini-3.1-flash-lite | generateContent |
| OpenAI | gpt-4.1-mini | Responses |

Adding another provider requires a reviewed server adapter, fixed HTTPS endpoint/credential policy, bounded input and output handling and common proposal validation. A model compatible with one of these adapters can be added through trusted server configuration, subject to actual capability and allowance verification. Never implement a public arbitrary proxy or accept arbitrary hosts. No browser-supplied credentials or URLs. Existing Bedrock-only module now exports the shared image preparation and proposal parser; its legacy interface and tests are preserved.

## Cost and data policy

- Each profile has its own model, enabled state, daily/monthly request ceilings and data policy. Default new profiles should be disabled, synthetic-only, and initially configured at 5 requests/day and 25/month for evaluation.
- The gateway requires verified owner identity, explicit consent for the selected source, fresh server-side entitlement for that source checksum, and an atomic quota reservation before any invocation. No automatic retries or provider fallback. Failed/uncertain requests consume their reservation. Provider errors are sanitized. Token counts are recorded; unverified pricing is null, not zero.
- This is an injected coordinator interface, NOT a working persistent quota store or entitlement verifier. Implement durable account-wide and per-owner quotas, idempotency, billing/credit verification, least-privilege transport, redacted logs, secure storage and admin settings before enabling. Request counts do not by themselves guarantee zero cost. If free allowance cannot be established for a provider, keep it disabled.
- AWS: retain active Free Plan, fresh credit and expiry checks; this is not a billing reservation. Gemini free-tier input/output can be used for service improvement under Google terms: no private supplier or customer data in free tier unless permissible and specifically reviewed. Restrict to server-approved synthetic/redacted fixtures initially. OpenAI API credits and ChatGPT subscription are separate; verify actual API project credits, eligible model and spend controls before use.
- Existing image bounds: 1 MiB original PNG/JPEG, 4 MP, 3000 px, 10 products/30 variants, 2048 output tokens. All output normalized to the existing ExtractionProposalV1; missing values null, source identity generated from original bytes, locators remain model claims. No direct catalogue write. PDF page pipeline is separate and outstanding.

## API references

- Gemini: https://ai.google.dev/api/generate-content ; https://ai.google.dev/gemini-api/docs/image-understanding ; https://ai.google.dev/gemini-api/docs/pricing
- OpenAI: https://developers.openai.com/api/docs/guides/images-vision ; https://platform.openai.com/pricing/
- Bedrock: docs/bedrock-extraction-pilot.md.

## Next integration milestone

Authenticated provider settings + secret provisioning, durable reservation store, source policy and allowance checks, actual bounded provider test on approved synthetic source, and existing Evidence Review UI integration. No automatic paid calls, account upgrade or source transmission without verified policy.
