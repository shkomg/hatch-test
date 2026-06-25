# Hatch — Campus Cashless-Vending Platform

Multi-tenant slice: `access` (authorize a badge tap) + `metering` (capture vends exactly-once).
Source of truth: [ASSIGNMENT.md](../ASSIGNMENT.md) (spec) · [DECISIONS.md](../DECISIONS.md) (ADRs) · [PLAN.md](../PLAN.md) (phased build + acceptance gates).

# Stack (pinned)

- **Runtime**: Node.js 24 LTS · **pnpm 11** workspaces (`packages/*`, `apps/*`).
- **Framework**: NestJS 11 — modular monolith, one module per bounded context.
- **ORM**: Drizzle ORM + **drizzle-kit** migrations (`up` only). Postgres 17.
- **Tests**: Vitest 3. **Validation**: class-validator + class-transformer. **Config**: @nestjs/config.
- **Boundaries**: ESLint 9 flat config + `eslint-plugin-boundaries`.
- **Container**: Docker + docker-compose; mock vendor runs **in-process** (no separate container).

# Hexagonal layout (per module)

```
apps/api/src/modules/{access,metering}/
  domain/        pure rules + value objects + entitlement strategy
  application/   use-cases — orchestrate ports only
  ports/         interfaces (re-exported from @hatch/contracts)
  adapters/inbound/    HTTP controllers, vendor webhook, DTOs
  adapters/outbound/   Drizzle repositories, vendor ACL
apps/api/src/shared/   Drizzle client, RLS tenant-context, tenant middleware (NO business rules)
packages/contracts/    shared kernel — branded ids, envelope, canonical events/commands, port interfaces
```

# Dependency Rule (mechanically linted)

- `domain/` and `application/` import **only** `ports/` and `@hatch/contracts`. Never an adapter, a DB client (`drizzle-orm`, `pg`), an HTTP/DTO type, or a vendor SDK.
- Adapters depend inward on the core; the core never depends on an adapter.
- A deliberate cross-layer import MUST fail `pnpm lint`.

# Hard Constraints

1. **Multi-Tenancy (RLS)**: Postgres Row-Level Security is non-negotiable. App code must never filter by `operator_id` in a `WHERE` clause alone. Connect as a **non-superuser** role with `FORCE ROW LEVEL SECURITY`; set `app.current_operator_id` via `SET LOCAL` inside `withTenant`.
2. **Fail-Closed**: If an authorization decision cannot be made (repo returns `null`, dependency down/timeout), **DENY**. Never fail open.
3. **Idempotency / exactly-once**: Vend capture dedupes on a `UNIQUE` idempotency key via `onConflictDoNothing`. Duplicate delivery is a successful **no-op** (2xx), never a throw or double-count. The DB constraint is the authority, not an app-side pre-check.
4. **Anti-corruption**: Vendor dialect (`mdb`, `dex`, `vendor_*`) exists in **exactly one** outbound adapter (`vendor-telemetry.adapter.ts`), translated via a binding table. It must never appear under any `domain/` or `application/` folder.
5. **Secrets**: From env via `@nestjs/config` only. None in code or images. Global `ValidationPipe({ whitelist: true })` on inbound HTTP.

# Engineering principles (KISS / DRY / proportional DDD)

- Use NestJS built-in DI: providers + **injection tokens** (`Symbol`/`const`) for ports; adapters bind to the token in the module. The core depends on the interface, never the concrete adapter.
- **No over-engineering**: no bespoke base-class hierarchies, no versioning layers, no abstractions for one-time operations. Apply a full hexagon only where logic is rich; light structure for plain CRUD.
- Money is integer **minor units** — never a float.
- Do not swallow errors on critical paths (authorize, idempotency).

# Test commands (one documented command each)

| Goal | Command |
|---|---|
| All tests | `pnpm test` |
| Fail-closed authorize | `pnpm vitest run authorize-access` |
| Idempotent capture | `pnpm vitest run capture-vend` |
| RLS cross-tenant (sequential) | `pnpm test:rls` |
| Boundary lint | `pnpm lint` |
| Full stack | `docker compose up --build` |

# Agent pipeline (call sequentially)

1. **architect** — designs the `contracts` kernel, ports, and RLS schema scaffolding first. No implementation code.
2. **coder** — implements use-cases + adapters against the ports.
3. **sec-tester** — writes the fail-closed, idempotency, and RLS cross-tenant tests; reviews DTO validation.
4. **reviewer** — grades the result against the five evaluation axes with file/line evidence. Read-only.
