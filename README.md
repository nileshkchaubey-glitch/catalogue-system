# XL Traders Catalogue Studio

Mobile-first catalogue management for product families, brand/size variants, departments, categories, collections, media, rates, customers, quotations and controlled buyer links. React + TypeScript frontend; Cloudflare Worker gateway; Supabase Auth, relational records and private storage.

## Start here

- [AGENTS.md](AGENTS.md) — provider-neutral AI/developer instructions.
- [Current status](docs/CURRENT_STATUS.md) — verified live release, pending changes, tests, next task.
- [Architecture](docs/ARCHITECTURE.md) — module map and data/security boundaries.
- [Development workflow](docs/DEVELOPMENT_WORKFLOW.md) — setup, QA, release and maintenance.
- [Documentation index](docs/INDEX.md) — current guidance vs historical evidence.

Repository: https://github.com/nileshkchaubey-glitch/catalogue-system (private).
Live application: https://catalogue-studio.nileshk-chaubey.workers.dev/
Use the current status document and Git to identify the actual candidate. The package manifest version is not a deployment identifier.

## Local setup

Use Node.js 24 LTS. Reuse installed dependencies if the lockfile matches; otherwise install from the lockfile using npm ci. Do not use live credentials or data for QA.

```sh
npm ci
npm run typecheck
npm test
npm run build:hosted
```

For local authenticated interactive development, use the unlinked synthetic Supabase setup described in [supabase-staging.md](docs/supabase-staging.md). Configure the ignored .dev.vars file with local SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY and the Worker-only CATALOGUE_WORKSPACE_WRITE_KEY, with its matching local DB digest. Never commit these values. Then run npm run dev and use http://127.0.0.1:5173.

Browser tests use the packaged Worker with an in-memory synthetic API fixture and disposable Chromium profiles. Build first. Set CHROMIUM_PATH to an installed Chrome/Edge when needed.

```sh
node --test --test-concurrency=1 tests/browser/send-test-handoff.test.mjs
node --test --test-isolation=none tests/browser/*.test.mjs
node scripts/run-supabase-acceptance.mjs --check
```

The real isolated acceptance stack is a pinned Linux amd64 Docker environment. See the development workflow before executing it; never point it at hosted Supabase.

## Main directories

| Directory | Responsibility |
| --- | --- |
| src/ | React views, forms, client state, API calls |
| src/features/ | Catalogue browser/data, entry, pricing, taxonomy |
| server/ | Worker routes, session/owner checks, data access, buyer/AI endpoints |
| shared/ | Pure contracts, validation, projections and calculations |
| supabase/ | Local configuration, immutable versioned migrations |
| tests/ | Unit, browser and real isolated integration tests |
| scripts/ | Development, packaging, diagnostics and migration/recovery tools |
| docs/ | Current status, architecture, workflow and historical evidence |

The live data store is Supabase. Older Sites/R2 migration documents are retained as historical recovery evidence; they are not instructions to overwrite production.
