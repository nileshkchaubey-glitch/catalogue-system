# XL Traders Catalogue Studio

Private, phone-first catalogue app: product families with brand/size variants, photos, rates, packing, customers, quotations and buyer links (web page, PDF, QR) shared on WhatsApp.

- Live app: https://catalogue-studio.nileshk-chaubey.workers.dev/
- Rules for AI/developers: [AGENTS.md](AGENTS.md)
- Live version and next work: [docs/STATUS.md](docs/STATUS.md) and issue #14
- Code map: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- Release steps: [docs/RELEASE.md](docs/RELEASE.md)

## Run it
Node.js 24.

```sh
npm ci
npm run typecheck
npm test
npm run build:hosted
```

Browser tests use a synthetic in-memory API: build first, then `node --test tests/browser/<file>.test.mjs` (set `CHROMIUM_PATH` if needed). Local sign-in with a synthetic database: see [docs/DATABASE.md](docs/DATABASE.md).

## Folders
| Folder | What is inside |
| --- | --- |
| `src/` | React app (screens, forms, client logic) |
| `src/features/` | Product entry, browser, pricing, taxonomy, import, sharing |
| `server/` | Cloudflare Worker: routes, session, Supabase access, share links |
| `shared/` | Rules used by app, server and tests (validation, projections, prices) |
| `supabase/` | Database migrations (never edit applied ones) |
| `tests/` | Unit tests, browser tests, isolated database tests |
| `scripts/` | Build, dev server and database acceptance tools |
| `docs/` | Status, architecture, release, database, owner guide, design, AI Exchange |
