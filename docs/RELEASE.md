# Release (owner approval required)

1. On the Dell, in `C:\dev\Catalogue-Studio\catalogue-system`, switch to the approved commit and run:
   ```sh
   npm ci
   npm test
   npm run build:hosted
   ```
2. Upload a new version without sending traffic to it:
   ```sh
   npx wrangler versions upload --env production --message "<commit> <what>"
   ```
3. Send all traffic to it (this is the release):
   ```sh
   npx wrangler versions deploy <version-id>@100% --env production --yes
   ```
4. Check the live app signed in: workspace loads, product count is right, the changed screen works.
5. Update `docs/STATUS.md` (live version and rollback) and issue #14.

Rollback: `npx wrangler versions deploy <previous-version-id>@100% --env production --yes`.

Plain `npx wrangler deploy` (no `--env`) goes to the preview Worker `xl-catalog-studio-preview`, not to the live app.
Secrets and settings stay in Cloudflare (`keep_vars`). A database migration is a separate step that needs its own approval (see docs/DATABASE.md).
