# Architecture and code map

## How a request flows
Browser (React, `src/main.tsx`) → same-origin Cloudflare Worker (`server/index.mjs` → `server/gateway.mjs`) → Supabase (`server/supabase.mjs`): private relational records, RPCs and private photos.

- Sign-in uses HTTP-only cookies. Every private request checks the owner (`X-Owner-Profile`).
- Saves send only changed records with the current revision; a stale revision is rejected (no lost edits).
- The Worker validates the whole workspace before saving (`valid()` in `server/worker.mjs`).
- Rules shared by app, server and tests live in `shared/`.

## Where to change things
| Area | Files |
| --- | --- |
| App shell, navigation, dialogs | `src/main.tsx`, `src/ui.tsx`, `src/session.tsx`, `src/confirm.ts`, `src/labels.ts` |
| Data model and product editor | `src/model.ts`, `src/editor.ts`, `src/family.tsx`, `src/forms.tsx`, `shared/workspace-records.mjs` |
| Product entry | `src/features/product-entry/` (Fast Entry, photo-first entry, packing and stock fields, photo tools, size cleanup) |
| Units, packing, Ready rules | `shared/units.mjs`, `shared/packing.mjs`, `shared/ready-gate.mjs`, `src/features/complete-queue.ts` |
| Product list, board, filters | `src/features/catalogue-browser/`, `src/product-actions.ts` |
| Departments, categories, collections | `src/features/taxonomy/`, `src/collection-builder.tsx`, `shared/taxonomy.json` |
| Rates, MRP, quotes | `src/features/pricing/`, `src/pricing.ts`, `src/bulk-pricing.tsx`, `shared/mrp.mjs`, `shared/quote-pricing.mjs` |
| Photos | `src/gallery.tsx`, `src/visual-photo-assignment.tsx`, `shared/workspace-media.mjs`, `shared/brands.mjs` |
| Import / export | `src/catalogue-excel*.ts(x)` (template Excel), `src/features/import/` (Google Sheets / CSV, two-way Google Sheet bridge with `tools/google-sheet/Code.gs`, see `docs/GOOGLE-SHEET.md`), PDF/OCR in `src/features/product-entry/` |
| Manual ChatGPT AI Exchange | `src/features/product-entry/AIProposalReview.tsx`, `server/ai-exchange.mjs`, `shared/ai-exchange.mjs`, `docs/AI-EXCHANGE.md` |
| Dashboard and notes | `src/smart-dashboard.tsx`, `server/private-notes.mjs`, `shared/private-notes.mjs` |
| Customers and quotations | `src/customer-actions.tsx`, `src/quotations.tsx`, `shared/customer-*.mjs` |
| Buyer links, buyer page, PDF, QR | `src/buyer-shares.tsx`, `src/features/sharing/`, `server/buyer-shares.mjs`, `shared/buyer-projection.mjs`, `shared/buyer-photos.mjs` |
| Test tools (hidden behind Help switch) | `src/test-tools.ts`, `src/test-catalogue-handoff.tsx`, `server/test-catalogue.mjs` |
| Styles | `src/style.css`, `src/organization.css`, `src/styles/` |
| Build and Worker packaging | `scripts/bundle.mjs`, `vite.config.mjs`, `wrangler.json` |
| Database | `supabase/migrations/` (applied files are never edited), `docs/DATABASE.md` |

## Rules the code enforces
- Family and variant IDs never change. Blank fields stay blank; nothing is guessed. Draft is not Ready.
- Buyer links carry only Ready sizes and buyer-safe fields (no purchase cost, MRP, notes or private photos). Approved selling rates appear only when the owner ticks the option.
- Links are bearer snapshots with expiry and revoke. Opening WhatsApp is not proof a message was sent.
- AI proposals are private and reviewed; they never publish, mark Ready or overwrite prices.
