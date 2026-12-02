# AI extraction decision — 2026-12-02

Status: manual evidence-guided workflow implemented; automatic external extraction deferred.

## Current supported paths

- Guided TSV: manually ask ChatGPT to extract only supported fields, paste and correct rows, inspect duplicate warnings, and confirm import as private drafts. Supports Brand and MRP.
- Source evidence review: select the original file (up to 10 MiB), select the source type, prepare a prompt containing its locally calculated SHA-256, manually attach the same file to ChatGPT, paste ExtractionProposalV1 JSON, and review source locators before approving drafts. The app does not upload the original file or call an AI API. The checksum verifies file identity, not correctness of a model's claims. Proposals are saved in the existing private extraction job model. V1 supports name, category, size, unit, purchase and selling, not brand or MRP.

## Provider feasibility

- ChatGPT Plus and API billing are separate: https://help.openai.com/en/articles/9039756-managing-billing-for-chatgpt-and-the-api-platform
- An eligible account may have promotional API credits, but eligibility, remaining credits, renewal and a hard zero-spend boundary have not been verified: https://help.openai.com/en/articles/20001626-api-credits-benefit-for-eligible-chatgpt-subscriptions
- Local Tesseract.js can OCR images without an external inference API when all runtime and language assets are locally hosted; it does not directly support PDF, and OCR alone does not produce a validated product schema: https://github.com/naptha/tesseract.js/blob/master/docs/faq.md
- Do not reuse Codex login credentials as a production extraction API, assume free provider quotas, or silently transmit supplier files. No API key, paid API, OCR package, or new service added.

Decision: keep the working manual paths as the zero-additional-API-cost release option. Before adding automatic extraction, verify provider authorization, durable cost controls, permitted source handling and retention, evidence quality against synthetic or owner-approved sources, and explicit review. Missing values remain unknown. An automated provider never receives direct catalogue write authority.

## Evidence and limits

Mobile Chromium fixture verifies source checksum mismatch rejection, correct proposal import and explicit reviewed draft application with blank prices and no outbound requests. This is a synthetic test, not a real AI extraction accuracy benchmark. Automatic PDF/photo recognition is not implemented. Existing release database acceptance remains blocked by unavailable dedicated runtime.
