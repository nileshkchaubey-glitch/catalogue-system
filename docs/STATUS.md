# Status

**Live:** Worker 22 (`609720ce-4921-4e0f-b2a0-2fa34cf6aa97`), released 13 Dec 2026 from commit `4eb8638` (Google Sheet bridge, phone Products header).
**Rollback:** Worker 21 (`8fec8dce-f4cf-444e-beb1-0a1bbe7c8e75`) — code only, not a database restore.
**Task list:** GitHub issue #14.
**Code:** GitHub `main` only (all old branches merged into its history, then deleted). Dell: one checkout `C:\dev\Catalogue-Studio\catalogue-system`; old unsaved Dell work is in `C:\dev\Catalogue-Studio\backup-2026-12-12.zip`.

## Live features
- Sign-in, private Supabase data and photos, quotations with history.
- Product entry: Fast Entry, photo-first entry, brand/size variants, MRP, packing, lid, minimum order, stock, units incl. Kg/Litre/Can.
- Finishing data: Complete products mode, Ready checklist (photo, size, unit, rate or Ask for quote), Needs review queue, Match photos by name, photo types (AI samples never reach buyers), Clean size text.
- Import/export: Excel template, PDF/OCR, manual ChatGPT AI Exchange, Google Sheets / CSV with review, two-way Google Sheet bridge (docs/GOOGLE-SHEET.md).
- Phone Products header: New product, camera, gallery and More in one row.
- Sharing: collection and customer links with photos and optional approved rates; buyer page with product cards, size chips, WhatsApp enquiry, A4 PDF, QR code.

## On hold
- Fix 12: 90-day / no-expiry links (needs a Supabase migration).

## Removed on 12 Dec 2026
Optional AI provider extraction (AWS Bedrock, Gemini, OpenAI APIs) — never configured in production. Historical release reports and old CI workflows (still in Git history).
