# Empulz Chat

Empulz Chat is a real-time team chat monorepo built with TypeScript, React, Fastify, PostgreSQL, and Valkey/Redis.

## Features

- **Workspaces, channels & direct messages:** Public/private channels, group DMs, channel categories, role-based permissions, and PostgreSQL Row-Level Security (RLS).
- **Real-time messaging:** WebSocket delivery (`@fastify/websocket`) with keyset pagination, unread/mention tracking, threads, reactions, pins, edits, polls, and saved items/reminders.
- **Rich composer & attachments:** TipTap editor, `@mentions`, slash commands, emoji & GIF pickers, link unfurling (GitHub & Google Drive), and image/file uploads (local filesystem or S3-compatible storage).
- **Authentication & security:** Argon2id passwords, JWT access tokens + rotating HttpOnly refresh cookies, signed file-session cookies, 2FA (TOTP + recovery codes), WebAuthn passkeys, and rate limiting.
- **Integrations:** GitHub link unfurling, Google Calendar OAuth & Meetings view (with on-demand sync), incoming webhooks, and workspace importer.
- **Background jobs (worker package):** BullMQ workers for email, media processing, scheduled messages, reminders, exports, and cleanup crons _(see [Current Limitations](#current-limitations))_.

## Tech Stack

- **Frontend (`frontend`):** React 19, Vite 8, TypeScript, Tailwind CSS v4, TanStack Query & Virtual, Zustand, TipTap, Lucide icons
- **Backend (`backend/api`):** Node.js 24, Fastify 5, Drizzle ORM, PostgreSQL 18 (`pg`), `ioredis`, BullMQ 6, `@aws-sdk/client-s3`, Sharp
- **Worker (`backend/worker`):** BullMQ 6, `ioredis`, Nodemailer / Resend fetch transport, Sharp, Web Push
- **Shared (`shared`):** Zod validation schemas, permission calculator, shared env parsing

## Folder Structure

```text
.
├── backend/
│   ├── api/          # Fastify REST API, WebSocket server, Drizzle schema & migrations
│   └── worker/       # BullMQ background job workers (code present, not live in stopgap deploy)
├── frontend/         # React SPA (Vite + Tailwind CSS + Vercel config)
├── shared/           # Shared Zod schemas, permissions, and env validation
├── docs/             # Architecture, setup, protocol, and deployment guides
├── infra/            # Local Postgres init scripts
├── scripts/          # Local dev runner (dev-local.mjs), smoke test, prod check
├── docker-compose.yml
├── Dockerfile.api
├── Dockerfile.worker
└── render.yaml
```

## Architecture

```mermaid
flowchart LR
  Browser["Browser (React SPA on Vercel)"] -->|"HTTPS /api/v1/* (Vercel proxy)"| API["Fastify API (Render)"]
  Browser -->|"WSS /ws"| API
  API -->|"Drizzle + RLS"| Postgres["PostgreSQL 18 (Supabase)"]
  API -->|"Rate limits, pub/sub, tickets (or memory shim)"| Valkey["Valkey / Redis"]
  API -->|"Signed uploads / downloads"| Storage["S3 / R2 or Local Disk"]
  Worker["BullMQ Workers (backend/worker — unfinished/not live)"] -.->|"Queues"| Valkey
  Worker -.->|"Jobs & crons"| Postgres
```

## Local Setup

### Prerequisites

- **Node.js 24** (see `.nvmrc`)
- **pnpm** (`>=10`, `pnpm@12.21.0`)
- **Docker & Docker Compose** (runs local PostgreSQL 18, Valkey 8, and Mailpit)

### Quick Start (Recommended)

```bash
pnpm install
pnpm dev:local
```

`pnpm dev:local` starts the local Docker Compose services (`postgres`, `valkey`, `mailpit`), prepares `.env.local` from `.env.local.example` / defaults, verifies all database/Valkey/SMTP hosts are local, runs migrations and demo seeds, and starts both `@empulz/api` (`http://localhost:4000`) and `@empulz/web` (`http://localhost:5173`).

See [docs/local-development.md](docs/local-development.md) for details.

## Commands

| Command                             | Description                                                           |
| ----------------------------------- | --------------------------------------------------------------------- |
| `pnpm dev:local`                    | Start local Docker services, migrate/seed local DB, and run API + Web |
| `pnpm dev`                          | Run `@empulz/api` and `@empulz/web` in parallel                       |
| `pnpm dev:api` / `pnpm dev:web`     | Run only the API or Web dev server                                    |
| `pnpm infra:up` / `pnpm infra:down` | Start or stop Docker Compose containers                               |
| `pnpm db:migrate`                   | Apply Drizzle migrations to `DATABASE_MIGRATION_URL`                  |
| `pnpm db:seed:demo`                 | Seed demo workspaces, channels, and sample data                       |
| `pnpm format:check` / `pnpm format` | Check or apply Prettier formatting                                    |
| `pnpm lint` / `pnpm lint:fix`       | Run ESLint across the workspace                                       |
| `pnpm typecheck`                    | Run TypeScript typechecks across all packages                         |
| `pnpm test`                         | Run unit tests (`shared`, `api`, `web`, `worker`)                     |
| `pnpm test:integration`             | Run API integration tests against local Postgres + Valkey             |
| `pnpm build`                        | Build production bundles for all packages                             |
| `pnpm demo:verify`                  | Verify demo seed and migration state                                  |
| `pnpm check`                        | Run `format:check`, `lint`, `typecheck`, and `test`                   |

## Environment Variables

Variable names and local defaults are documented in [`.env.example`](.env.example). Never commit real `.env` files or secrets.

Key variable groups:

- **Database:** `DATABASE_URL` (runtime role with RLS), `DATABASE_MIGRATION_URL` (owner role for migrations)
- **Redis / Valkey:** `VALKEY_URL` (and `TEST_VALKEY_URL` for tests)
- **Auth & Security:** `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `APP_ENCRYPTION_KEY`, `ORIGIN_SECRET`, `COOKIE_CROSS_DOMAIN`, `TRUST_PROXY`
- **App & CORS:** `NODE_ENV`, `HOST`, `PORT`, `LOG_LEVEL`, `WEB_ORIGIN`, `CORS_ORIGIN`, `APP_URL`
- **Storage:** `STORAGE_DRIVER` (`local` or `s3`), `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_ENDPOINT`, `S3_REGION`
- **Web (`frontend`):** `VITE_API_URL`, `VITE_WS_URL`
- **Optional Integrations / Email:** `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `GITHUB_REDIRECT_URI`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`, `GOOGLE_DRIVE_API_KEY`, `GIPHY_API_KEY`, `TENOR_API_KEY`, `OPENAI_API_KEY`, `AI_API_KEY`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, `TURNSTILE_SECRET_KEY`, `AUTO_VERIFY_EMAIL`

## Tests

- **Unit tests:** `pnpm test` (Vitest across `shared`, `backend/api`, `frontend`, and `backend/worker`).
- **Integration tests:** `pnpm test:integration` (runs API integration tests against local PostgreSQL and Valkey).

## Deployment

- **Frontend (`frontend`):** Deployed on **Vercel** (`frontend/vercel.json` proxies `/api/v1/*` to the Render API).
- **API (`backend/api`):** Deployed on **Render** using [`render.yaml`](render.yaml) and [`Dockerfile.api`](Dockerfile.api).
- **Database:** **Supabase** PostgreSQL.

See [docs/render-migration.md](docs/render-migration.md) and [docs/render-env-checklist.md](docs/render-env-checklist.md) for deployment checklists.

## Current Limitations

- **No background workers running in production (unfinished):** The Render stopgap deployment runs `backend/api` only, without `backend/worker` or a live Redis/Valkey service. Transactional emails, scheduled messages, saved reminders, link unfurl jobs, data exports, and cleanup crons do **not** run in the live environment yet.
- **Google Calendar sync:** Works on-demand when opening the Meetings view (background polling worker is not live).
- **Ephemeral local storage on Render free tier:** When `STORAGE_DRIVER=local` is used on Render, uploaded files are lost on restart or spin-down until `STORAGE_DRIVER=s3` (e.g., Cloudflare R2) is configured.

## Contributing

1. Create a new branch from `master`.
2. Make your changes and verify all CI checks pass locally (`pnpm check`, `pnpm test:integration`, `pnpm build`).
3. Open a pull request.

See [CONTRIBUTING.md](CONTRIBUTING.md) for details.
