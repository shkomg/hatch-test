# Hatch

Multi-tenant access and metering slice for the Hatch campus cashless-vending platform.

## Requirements

- Node.js 24
- pnpm 11
- Docker

## Install

```bash
source ~/.nvm/nvm.sh
nvm use 24
corepack enable
corepack prepare pnpm@11.9.0 --activate
pnpm install
```

## Run in 60 Seconds

```bash
cp .env.example .env
docker compose up --build
```

The API listens on `http://localhost:${PORT}` from your `.env` file.
The PostgreSQL admin role is exposed on `localhost:55432` to avoid common local `5432` collisions.

## Demo

With the stack running (`docker compose up`), run a guided, color-coded walkthrough that
fires real HTTP requests and prints each request/response plus a PASS/FAIL check:

```bash
pnpm demo
```

It opens by seeding a two-operator topology and printing it hierarchically
(operator → machines/vendor codes → badges → entitlements), then exercises every
critical path end-to-end: authorize ALLOW / NOT_ENTITLED / invalid-tenant-context(400), exactly-once
vend capture (duplicate redelivery is a 202 no-op), unknown-machine 404, DTO/vendor-dialect
400s, and cross-tenant RLS isolation proven at the DB layer. It closes with a recorded-telemetry
report: the authorize attempt log plus vendor-like per-fleet / per-machine vend rollups read
back through the RLS-scoped app role. Seeding is non-destructive (random ids per run) and
reads `DATABASE_URL`, `APP_DB_URL`, and `PORT` from `.env`.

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