# Hatch

Multi-tenant access and metering slice for the Hatch campus cashless-vending platform.

## Requirements

- Node.js 24
- pnpm 9
- Docker

## Install

```bash
source ~/.nvm/nvm.sh
nvm use 24
corepack enable
corepack prepare pnpm@9.0.0 --activate
pnpm install
```

## Run in 60 Seconds

```bash
cp .env.example .env
docker compose up --build
```

The API listens on `http://localhost:${PORT}` from your `.env` file.
The PostgreSQL admin role is exposed on `localhost:55432` to avoid common local `5432` collisions.

## Commands

```bash
pnpm lint
pnpm build
pnpm test
pnpm vitest run authorize-access
pnpm vitest run capture-vend
pnpm test:rls
pnpm db:generate
pnpm db:migrate
```

`pnpm test:rls` is a hard proof command: it fails if `DATABASE_URL` or `APP_DB_URL` are missing, if no RLS tests execute, or if any RLS tests are skipped.

## DB-Backed Test Run

```bash
DATABASE_URL=postgres://hatch:hatch@localhost:55432/hatch \
APP_DB_URL=postgres://app_user:change_me_app_password@localhost:55432/hatch \
pnpm test
```

The app role password is provisioned from `APP_DB_URL`; avoid committing real credentials and rotate any local default before shared environments.
The runtime NestJS database client requires `APP_DB_URL` and does not fall back to `DATABASE_URL`.
Machine bindings use neutral external naming (`external_machine_code`) to keep vendor dialect vocabulary confined to the ACL boundary.

## AI Curation Trace

Agent-driven implementation and human curation decisions are tracked in `docs/ai-curation-log.md`.
Each entry links a prompt intent to resulting files/tests/ADRs for reviewer traceability.

## Endpoints

- `POST /authorize`
- `POST /vendor/webhook`
- `POST /vendor-mock/vend`