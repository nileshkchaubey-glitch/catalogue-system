# Status

**Live:** Worker 20 (`7e734a4d-ae0e-40ae-8df3-47bf0e25383d`), released 12 Dec 2026 from commit `9529e5e`.
**Rollback:** Worker 19 (`6b3c1de8-a03d-4281-a095-1bf0e39a3e5d`) — code only, not a database restore.
**Task list:** GitHub issue #14.
**Code:** GitHub `main` only (all old branches merged into its history, then deleted). Dell: one checkout `C:\dev\Catalogue-Studio\catalogue-system`; old unsaved Dell work is in `C:\dev\Catalogue-Studio\backup-2026-12-12.zip`.

## Live features
- Sign-in, private Supabase data and photos, quotations with history.
- Product entry: Fast Entry, photo-first entry, brand/size variants, MRP, packing, lid, minimum order, stock, units incl. Kg/Litre/Can.
- Finishing data: Complete products mode, Ready checklist (photo, size, unit, rate or Ask for quote), Needs review queue, Match photos by name, photo types (AI samples never reach buyers), Clean size text.
- Import/export: Excel template, PDF/OCR, manual ChatGPT AI Exchange, Google Sheets / CSV with review.
- Sharing: collection and customer links with photos and optional approved rates; buyer page with product cards, size chips, WhatsApp enquiry, A4 PDF, QR code.

## On hold
- Fix 12: 90-day / no-expiry links (needs a Supabase migration).

## Removed on 12 Dec 2026
Optional AI provider extraction (AWS Bedrock, Gemini, OpenAI APIs) — never configured in production. Historical release reports and old CI workflows (still in Git history).
