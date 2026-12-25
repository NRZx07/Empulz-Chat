# Local Development Guide (`pnpm dev:local`)

## Why `pnpm dev` Can Hit Remote Services

`pnpm dev` runs `@empulz/api` (`tsx watch src/server.ts`) and `@empulz/web` (`vite`) in parallel. By default, `backend/api/src/config.ts` (`loadEnvIfPresent()`) walks up from `backend/api` and loads the root `.env` file. If your root `.env` points to remote production databases or caches, `pnpm dev` will connect to those remote hosts.

## Safe Local Stack (`pnpm dev:local`)

Use `pnpm dev:local` to run the entire app strictly against local Docker Compose services (`postgres`, `valkey`, `mailpit`) without ever reading `.env`:

1. **Gitignored `.env.local`**: On first run, `scripts/dev-local.mjs` generates `.env.local` from `.env.example` (already ignored via `.env.*` in `.gitignore`) with freshly generated throwaway `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, and `APP_ENCRYPTION_KEY`, plus `AUTO_VERIFY_EMAIL=true`, `STORAGE_DRIVER=local`, and `MAILPIT_HOST=127.0.0.1`.
2. **Localhost Guard**: Before starting anything, `scripts/dev-local.mjs` verifies that `DATABASE_URL`, `DATABASE_MIGRATION_URL`, `VALKEY_URL`, and `MAILPIT_HOST` all point to `localhost`, `127.0.0.1`, or `::1`. Any non-local host aborts startup immediately.
3. **`.env` Isolation**: `scripts/dev-local.mjs` strips inherited shell variables and sets `EMPULZ_SKIP_DOTENV=1` so `backend/api/src/config.ts` and `backend/api/src/db/seed.ts` never load `.env`.
4. **Automatic Setup**: Starts `postgres`, `valkey`, and `mailpit` via `docker compose --env-file .env.local up -d --wait`, runs `db:migrate` and `db:seed:demo`, then launches the API (`http://localhost:4000`) and Web (`http://localhost:5173`).

## Quick Start

```bash
pnpm dev:local
```

- Web UI: `http://localhost:5173`
- API Health: `http://localhost:4000/health/livez`
- Mailpit UI: `http://127.0.0.1:8025`
