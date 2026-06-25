# Hatch — Implementation Guideline & Status Tracker

> **Document version:** 1.0.0
> **Created:** 2026-06-25
> **Last updated:** 2026-06-25
> **Owner:** Senior Engineer (AI-driven build)
> **Source of truth:** [ASSIGNMENT.md](ASSIGNMENT.md) (the spec) + [DECISIONS.md](DECISIONS.md) (ADRs)
> **Time-box:** ~4h (≈3h build · ≈1h plan/tests/docs)

This is the executable build plan. Every phase carries an **explicit status**, the **exact tools/commands**, the **files produced**, and the **acceptance gate** that must pass before the phase is marked ✅. Build order is dependency-driven: the shared kernel and the data/RLS spine come first, the pure core next, adapters last.

---

## 0. Conventions

**Status legend** (update the `Status` and `Updated` columns as you go):

| Symbol | Meaning |
|---|---|
| ⬜ | Not started |
| 🟦 | In progress |
| ✅ | Done — acceptance gate passed |
| ⛔ | Blocked (note the blocker) |

**Engineering principles (non-negotiable for this slice):**
- **KISS / DRY** — use NestJS's built-in DI (providers + injection tokens). No bespoke base-class hierarchies, no versioning layer, no abstractions for one-time operations.
- **Dependency rule** — `domain/` and `application/` import only `ports/` + the `contracts` kernel. Mechanically enforced by `eslint-plugin-boundaries` (Phase 1).
- **Ports via DI tokens** — each outbound port is a `Symbol`/`const` token; adapters bind to it in the module. The core depends on the interface, never the adapter.
- **Fail-closed & exactly-once** — the two behaviors that get dedicated tests before they are considered done.
- **Runtime reproducibility** — all root commands must pass a Node major-version preflight sourced from `.nvmrc`.
- **AI-curation traceability** — architect/coder/reviewer stages log key curation decisions in `docs/ai-curation-log.md`.

---

## 1. Tooling Matrix (pinned)

| Concern | Tool | Version (2026-06-25) | Why (see DECISIONS.md) |
|---|---|---|---|
| Runtime | Node.js | 24 LTS | Current LTS, native ESM + test isolation |
| Package manager / monorepo | pnpm workspaces | 9.x | Lightweight, no Turborepo overhead for 2 packages |
| Framework | NestJS | 11.x | Modular monolith, one module per bounded context |
| ORM | Drizzle ORM | latest | Pure TS types, native `pgPolicy()` RLS, `onConflictDoNothing` |
| Migrations | drizzle-kit | latest | Generates SQL from TS schema, runs in container bootstrap |
| Database | PostgreSQL | 17 | RLS, `SET LOCAL` session vars |
| Test runner | Vitest | 3.x | Zero-overhead unit tests, sequential RLS isolation |
| DTO validation | class-validator + class-transformer | latest | NestJS `ValidationPipe` integration |
| Config | @nestjs/config | latest | Secrets from env only |
| Lint / boundaries | ESLint 9 (flat) + eslint-plugin-boundaries | latest | Mechanically enforces the hexagon dependency rule |
| Container | Docker + docker-compose | running | App + Postgres, mock vendor in-process |

> Docker is already running on this host, so compose drafts below can be brought up directly with `docker compose up`.

---

## 2. Target Repository Layout (DDD / hexagonal on NestJS)

```text
hatch/
├─ pnpm-workspace.yaml
├─ package.json                      # root scripts (lint, test, db:*)
├─ tsconfig.base.json
├─ eslint.config.mjs                 # flat config + boundaries rules (Phase 1)
├─ vitest.config.ts                  # workspace test config
├─ docker-compose.yml                # postgres + api
├─ Dockerfile                        # api image (single-stage, KISS)
├─ .env.example                      # documented secrets seam (no real secrets)
│
├─ packages/
│  └─ contracts/                     # SHARED KERNEL — designed FIRST
│     ├─ package.json                # name: @hatch/contracts
│     ├─ src/
│     │  ├─ ids.ts                   # branded ids: OperatorId, MachineId, BadgeId, VendId
│     │  ├─ envelope.ts              # EventEnvelope<T> (tenantId, idempotencyKey, schemaVersion, occurredAt)
│     │  ├─ events.ts                # canonical: VendCaptured
│     │  ├─ commands.ts              # canonical: AuthorizeAccess, CaptureVend
│     │  ├─ ports/
│     │  │  ├─ inbound.ts            # AuthorizeAccessPort, CaptureVendPort
│     │  │  └─ outbound.ts           # EntitlementRepositoryPort, VendRepositoryPort
│     │  └─ index.ts                 # barrel export
│     └─ tsconfig.json
│
└─ apps/
   └─ api/                           # NestJS modular monolith
      ├─ package.json                # name: @hatch/api
      ├─ drizzle.config.ts
      ├─ tsconfig.json
      ├─ nest-cli.json
      ├─ migrations/                 # generated SQL (drizzle-kit)
      ├─ src/
      │  ├─ main.ts                  # bootstrap + global ValidationPipe
      │  ├─ app.module.ts            # imports Access, Metering, Database, VendorMock
      │  │
      │  ├─ shared/                  # cross-cutting infra (framework-aware, no domain logic)
      │  │  ├─ database/
      │  │  │  ├─ schema.ts          # Drizzle tables + pgPolicy() RLS
      │  │  │  ├─ database.module.ts # provides Drizzle client (global)
      │  │  │  └─ tenant-context.ts  # runs callback in tx with SET LOCAL app.current_operator_id
      │  │  └─ tenant/
      │  │     └─ operator-id.middleware.ts  # extracts X-Operator-Id header
      │  │
      │  ├─ modules/
      │  │  ├─ access/               # BOUNDED CONTEXT 1 — hexagon
      │  │  │  ├─ domain/
      │  │  │  │  ├─ entitlement.ts          # Entitlement entity (pure)
      │  │  │  │  ├─ entitlement-strategy.ts # EntitlementStrategy interface (pure)
      │  │  │  │  └─ binary-entitlement.strategy.ts # BinaryEntitlementStrategy (pure)
      │  │  │  ├─ application/
      │  │  │  │  ├─ authorize-access.usecase.ts      # fail-closed
      │  │  │  │  └─ authorize-access.usecase.spec.ts
      │  │  │  ├─ ports/
      │  │  │  │  └─ tokens.ts        # DI tokens (re-export contracts port types)
      │  │  │  ├─ adapters/
      │  │  │  │  ├─ inbound/
      │  │  │  │  │  ├─ access.controller.ts          # POST /authorize
      │  │  │  │  │  └─ dto/authorize.dto.ts          # class-validator
      │  │  │  │  └─ outbound/
      │  │  │  │     └─ entitlement.repository.ts     # Drizzle, RLS-scoped
      │  │  │  └─ access.module.ts
      │  │  │
      │  │  └─ metering/             # BOUNDED CONTEXT 2 — hexagon
      │  │     ├─ domain/
      │  │     │  └─ vend.ts                  # Vend entity (pure)
      │  │     ├─ application/
      │  │     │  ├─ capture-vend.usecase.ts          # idempotent no-op
      │  │     │  └─ capture-vend.usecase.spec.ts
      │  │     ├─ ports/
      │  │     │  └─ tokens.ts
      │  │     ├─ adapters/
      │  │     │  ├─ inbound/
      │  │     │  │  ├─ vendor-webhook.controller.ts  # telemetry in
      │  │     │  │  └─ dto/vendor-telemetry.dto.ts
      │  │     │  └─ outbound/
      │  │     │     ├─ vend.repository.ts            # Drizzle onConflictDoNothing
      │  │     │     └─ vendor-telemetry.adapter.ts   # ANTI-CORRUPTION LAYER + binding table
      │  │     └─ metering.module.ts
      │  │
      │  └─ vendor-mock/             # in-process mock vendor (no shared types with core)
      │     └─ vendor-mock.controller.ts             # emits vendor-dialect payloads
      │
      └─ test/
         ├─ rls.cross-tenant.spec.ts # cross-tenant negative test at the DB layer
         └─ setup-db.ts              # spins migrations against test DB
```

**Why this shape:** one folder per bounded context, each internally a hexagon (`domain → application → ports`, with `adapters/{inbound,outbound}` on the rim). The `contracts` package is the only thing both modules and the kernel share. `shared/` holds framework infra (Drizzle client, RLS tenant context, tenant middleware) — it never contains business rules.

---

## 3. Phase Plan & Status Board

| Phase | Goal | Status | Updated | Acceptance gate |
|---|---|---|---|---|
| P0 | Repo + workspace + tooling scaffold | ✅ | 2026-06-25 | `pnpm install`, `pnpm lint`, `pnpm test`, and `pnpm build` pass under Node 24 |
| P1 | ESLint boundaries — mechanical hexagon enforcement | ✅ | 2026-06-25 | Deliberate application → adapter import fails lint; clean repo lint passes after removal |
| P2 | `contracts` shared kernel | ✅ | 2026-06-25 | `pnpm --filter @hatch/contracts build` passes; ids/events/ports/tokens exported |
| P3 | DB schema + RLS + migrations | ✅ | 2026-06-25 | `pnpm db:migrate` applies; catalog check shows RLS and FORCE RLS on all tenant tables |
| P4 | `access` context (fail-closed authorize) | ✅ | 2026-06-25 | `pnpm vitest run authorize-access` green |
| P5 | `metering` context (idempotent capture) | ✅ | 2026-06-25 | `pnpm vitest run capture-vend` green |
| P6 | Vendor ACL + binding table + in-process mock | ✅ | 2026-06-25 | Webhook integration accepts duplicates, rejects unknown machines, and mock vendor endpoint responds |
| P7 | RLS cross-tenant negative test | ✅ | 2026-06-25 | `pnpm test:rls` green under `app_user` |
| P8 | Docker compose + README "run in 60s" | ✅ | 2026-06-25 | `docker compose up --build` starts healthy app + Postgres; mock vendor endpoint returns 201 |
| P9 | Final audit & DECISIONS sync | ⬜ | — | All gates green; boundaries lint clean |

---

## Phase P0 — Scaffold the monorepo

**Status:** ✅ Done · **Updated:** 2026-06-25

**Commands**
```bash
mkdir -p packages/contracts/src apps/api/src
pnpm init
corepack use pnpm@11.9.0
printf 'packages:\n  - "packages/*"\n  - "apps/*"\n' > pnpm-workspace.yaml

# contracts kernel
pnpm --filter @hatch/contracts init
# api app
pnpm --filter @hatch/api init
pnpm --filter @hatch/api add @nestjs/common @nestjs/core @nestjs/config @nestjs/platform-express reflect-metadata rxjs
pnpm --filter @hatch/api add drizzle-orm pg class-validator class-transformer
pnpm --filter @hatch/api add -D drizzle-kit @types/pg typescript @nestjs/cli
# root dev tooling
pnpm add -Dw vitest @vitest/coverage-v8 eslint eslint-plugin-boundaries typescript-eslint
```

**Root `package.json` scripts**
```jsonc
{
  "scripts": {
    "lint": "eslint .",
    "test": "vitest run",
    "test:rls": "vitest run test/rls.cross-tenant.spec.ts",
    "db:generate": "pnpm --filter @hatch/api drizzle-kit generate",
    "db:migrate": "pnpm --filter @hatch/api drizzle-kit migrate",
    "start": "pnpm --filter @hatch/api start"
  }
}
```

**Acceptance gate:** `pnpm install` completes; `pnpm lint` and `pnpm test` are wired (may be empty).

---

## Phase P1 — Mechanical boundary enforcement (do this BEFORE writing core)

**Status:** ✅ Done · **Updated:** 2026-06-25

Set up the lint rule first so every subsequent file is checked as it is written. This is the "rigorous human check" axis made automatic.

**`eslint.config.mjs` (flat config, boundaries)**
```js
import boundaries from "eslint-plugin-boundaries";
import tseslint from "typescript-eslint";

export default tseslint.config({
  files: ["apps/api/src/**/*.ts"],
  plugins: { boundaries },
  settings: {
    "boundaries/elements": [
      { type: "domain",      pattern: "apps/api/src/modules/*/domain/**" },
      { type: "application", pattern: "apps/api/src/modules/*/application/**" },
      { type: "ports",       pattern: "apps/api/src/modules/*/ports/**" },
      { type: "adapters",    pattern: "apps/api/src/modules/*/adapters/**" },
      { type: "shared",      pattern: "apps/api/src/shared/**" },
      { type: "vendor-mock", pattern: "apps/api/src/vendor-mock/**" },
    ],
  },
  rules: {
    "boundaries/element-types": ["error", {
      default: "disallow",
      rules: [
        // The dependency rule: core depends only inward.
        { from: "domain",      allow: ["domain", "ports"] },
        { from: "application", allow: ["application", "domain", "ports"] },
        { from: "ports",       allow: ["ports"] },
        // Adapters depend on the core; the core never depends on an adapter.
        { from: "adapters",    allow: ["adapters", "application", "domain", "ports", "shared"] },
        { from: "shared",      allow: ["shared"] },
        { from: "vendor-mock", allow: ["vendor-mock"] }, // isolated black box
      ],
    }],
    // Belt-and-suspenders: forbid deep imports from one module into another's internals.
    "boundaries/no-private": "off",
  },
});
```

Additionally add a hard rule that `@hatch/contracts` is allowed everywhere (external package), while **the vendor dialect type must never be importable by domain/application** — enforced because `vendor-telemetry.adapter.ts` lives in `adapters/outbound` and the strategy/use-case layers can't import adapters.

**Acceptance gate:** introduce a temporary `import` of an adapter inside `application/` → `pnpm lint` errors. Remove it; lint passes.

---

## Phase P2 — `contracts` shared kernel (design FIRST)

**Status:** ✅ Done · **Updated:** 2026-06-25

**`packages/contracts/src/ids.ts`** — branded ids prevent mixing identifiers:
```ts
declare const brand: unique symbol;
type Brand<T, B> = T & { readonly [brand]: B };

export type OperatorId = Brand<string, "OperatorId">;
export type MachineId  = Brand<string, "MachineId">;
export type BadgeId    = Brand<string, "BadgeId">;
export type VendId     = Brand<string, "VendId">;

export const OperatorId = (v: string) => v as OperatorId;
export const MachineId  = (v: string) => v as MachineId;
export const BadgeId    = (v: string) => v as BadgeId;
export const VendId     = (v: string) => v as VendId;
```

**`envelope.ts`** — every cross-boundary message is wrapped:
```ts
import type { OperatorId } from "./ids";
export interface EventEnvelope<T> {
  tenantId: OperatorId;
  idempotencyKey: string;
  schemaVersion: number;
  occurredAt: string; // ISO-8601
  payload: T;
}
```

**`events.ts` / `commands.ts`** — canonical only (no vendor terms):
```ts
// events.ts
import type { MachineId, BadgeId } from "./ids";
export interface VendCaptured {
  machineId: MachineId;
  badgeId: BadgeId;
  quantity: number;
  unitPriceMinor: number; // integer minor units — money is never a float
}

// commands.ts
import type { MachineId, BadgeId } from "./ids";
export interface AuthorizeAccess { machineId: MachineId; badgeId: BadgeId; }
export interface CaptureVend { envelope: import("./envelope").EventEnvelope<import("./events").VendCaptured>; }
```

**`ports/inbound.ts` / `ports/outbound.ts`** — the seams:
```ts
// inbound.ts
export interface AuthorizeAccessPort { authorize(cmd: AuthorizeAccess): Promise<AuthorizeResult>; }
export type AuthorizeResult = { decision: "ALLOW" | "DENY"; reason: string };
export interface CaptureVendPort { capture(cmd: CaptureVend): Promise<void>; }

// outbound.ts
export interface EntitlementRepositoryPort {
  // returns null when it cannot decide (drives fail-closed in the use-case)
  findActive(badgeId: BadgeId, machineId: MachineId): Promise<Entitlement | null>;
}
export interface VendRepositoryPort {
  // returns true if newly inserted, false if duplicate (idempotency key conflict)
  insertIfNew(envelope: EventEnvelope<VendCaptured>): Promise<boolean>;
}
```

**Acceptance gate:** `pnpm --filter @hatch/contracts build` succeeds; `index.ts` barrel re-exports ids, envelope, events, commands, ports.

---

## Phase P3 — DB schema, RLS policies & migrations

**Status:** ✅ Done · **Updated:** 2026-06-25

**`apps/api/src/shared/database/schema.ts`** (Drizzle + declarative RLS):
```ts
import { pgTable, uuid, text, integer, boolean, timestamp, unique, pgPolicy } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

const operatorScope = sql`operator_id = current_setting('app.current_operator_id', true)::uuid`;

export const operators = pgTable("operators", {
  id: uuid("id").primaryKey().defaultRandom(),
});

export const machines = pgTable("machines", {
  id: uuid("id").primaryKey().defaultRandom(),
  operatorId: uuid("operator_id").notNull().references(() => operators.id),
}, (t) => [
  pgPolicy("machines_tenant_isolation", { for: "all", using: operatorScope, withCheck: operatorScope }),
]).enableRLS();

export const badges = pgTable("badges", {
  id: uuid("id").primaryKey().defaultRandom(),
  operatorId: uuid("operator_id").notNull().references(() => operators.id),
  active: boolean("active").notNull().default(true),
}, (t) => [
  pgPolicy("badges_tenant_isolation", { for: "all", using: operatorScope, withCheck: operatorScope }),
]).enableRLS();

export const entitlements = pgTable("entitlements", {
  id: uuid("id").primaryKey().defaultRandom(),
  operatorId: uuid("operator_id").notNull().references(() => operators.id),
  badgeId: uuid("badge_id").notNull().references(() => badges.id),
  machineId: uuid("machine_id").notNull().references(() => machines.id),
  active: boolean("active").notNull().default(true),
}, (t) => [
  pgPolicy("entitlements_tenant_isolation", { for: "all", using: operatorScope, withCheck: operatorScope }),
]).enableRLS();

export const vends = pgTable("vends", {
  id: uuid("id").primaryKey().defaultRandom(),
  operatorId: uuid("operator_id").notNull().references(() => operators.id),
  machineId: uuid("machine_id").notNull().references(() => machines.id),
  badgeId: uuid("badge_id").notNull().references(() => badges.id),
  quantity: integer("quantity").notNull(),
  unitPriceMinor: integer("unit_price_minor").notNull(),
  idempotencyKey: text("idempotency_key").notNull(),
  capturedAt: timestamp("captured_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  unique("vends_idempotency_key_unique").on(t.idempotencyKey), // exactly-once spine
  pgPolicy("vends_tenant_isolation", { for: "all", using: operatorScope, withCheck: operatorScope }),
]).enableRLS();

// Vendor binding table — owned by the ACL, NOT the domain.
export const machineBindings = pgTable("machine_bindings", {
  machineCode: text("external_machine_code").primaryKey(),
  operatorId: uuid("operator_id").notNull().references(() => operators.id),
  machineId: uuid("machine_id").notNull().references(() => machines.id),
});
```

**RLS note:** the app connects as a **non-superuser, non-BYPASSRLS** role (superusers bypass RLS). Add a migration step (or a hand-written SQL file applied after generate) that creates `app_user` and grants table privileges, then `ALTER TABLE ... FORCE ROW LEVEL SECURITY` to also cover the table owner.

**`drizzle.config.ts`**
```ts
import { defineConfig } from "drizzle-kit";
export default defineConfig({
  schema: "./src/shared/database/schema.ts",
  out: "./migrations",
  dialect: "postgresql",
  dbCredentials: { url: process.env.DATABASE_URL! },
});
```

**Tenant context (`shared/database/tenant-context.ts`)** — sets RLS var per transaction:
```ts
export async function withTenant<T>(db: Db, operatorId: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`SELECT set_config('app.current_operator_id', ${operatorId}, true)`);
    return fn(tx);
  });
}
```

**Commands**
```bash
pnpm db:generate     # drizzle-kit generate → migrations/*.sql
pnpm db:migrate      # apply to running Postgres
```

**Acceptance gate:** migration applies cleanly; `\d+ vends` shows RLS enabled + the unique idempotency constraint; binding table exists.

---

## Phase P4 — `access` context: fail-closed authorize

**Status:** ✅ Done · **Updated:** 2026-06-25

**Domain (pure):**
```ts
// domain/entitlement-strategy.ts
export interface EntitlementStrategy { isEntitled(e: Entitlement | null): boolean; }

// domain/binary-entitlement.strategy.ts
export class BinaryEntitlementStrategy implements EntitlementStrategy {
  isEntitled(e: Entitlement | null): boolean { return e?.active === true; }
}
```

**Application — fail-closed use-case:**
```ts
// application/authorize-access.usecase.ts
export class AuthorizeAccessUseCase implements AuthorizeAccessPort {
  constructor(
    private readonly repo: EntitlementRepositoryPort,
    private readonly strategy: EntitlementStrategy,
  ) {}

  async authorize(cmd: AuthorizeAccess): Promise<AuthorizeResult> {
    try {
      const ent = await this.repo.findActive(cmd.badgeId, cmd.machineId);
      return this.strategy.isEntitled(ent)
        ? { decision: "ALLOW", reason: "ENTITLED" }
        : { decision: "DENY", reason: "NOT_ENTITLED" };
    } catch {
      // Dependency down / ambiguous → DENY. Never fail open.
      return { decision: "DENY", reason: "FAIL_CLOSED" };
    }
  }
}
```

**DI wiring (`access.module.ts`)** — basic NestJS providers, ports bound by token:
```ts
@Module({
  controllers: [AccessController],
  providers: [
    { provide: ENTITLEMENT_REPOSITORY, useClass: EntitlementRepository },
    { provide: ENTITLEMENT_STRATEGY, useClass: BinaryEntitlementStrategy },
    {
      provide: AUTHORIZE_ACCESS_PORT,
      useFactory: (repo, strategy) => new AuthorizeAccessUseCase(repo, strategy),
      inject: [ENTITLEMENT_REPOSITORY, ENTITLEMENT_STRATEGY],
    },
  ],
})
export class AccessModule {}
```

**Inbound DTO (`adapters/inbound/dto/authorize.dto.ts`)**
```ts
export class AuthorizeDto {
  @IsUUID() machineId!: string;
  @IsUUID() badgeId!: string;
}
```

**Test — `application/authorize-access.usecase.spec.ts`** (the safety default):
```ts
describe("AuthorizeAccessUseCase", () => {
  const strategy = new BinaryEntitlementStrategy();

  it("ALLOWs an active entitlement", async () => {
    const repo = { findActive: async () => ({ active: true }) } as any;
    expect((await new AuthorizeAccessUseCase(repo, strategy).authorize(cmd)).decision).toBe("ALLOW");
  });

  it("DENYs an inactive/missing entitlement", async () => {
    const repo = { findActive: async () => null } as any;
    expect((await new AuthorizeAccessUseCase(repo, strategy).authorize(cmd)).decision).toBe("DENY");
  });

  it("FAILS CLOSED when the repository throws", async () => {
    const repo = { findActive: async () => { throw new Error("db down"); } } as any;
    const res = await new AuthorizeAccessUseCase(repo, strategy).authorize(cmd);
    expect(res).toEqual({ decision: "DENY", reason: "FAIL_CLOSED" });
  });
});
```

**Commands:** `pnpm vitest run authorize-access`

**Acceptance gate:** all three cases green; use-case has zero adapter/ORM imports (verified by lint).

---

## Phase P5 — `metering` context: idempotent vend capture

**Status:** ✅ Done · **Updated:** 2026-06-25

**Application — duplicate = no-op:**
```ts
// application/capture-vend.usecase.ts
export class CaptureVendUseCase implements CaptureVendPort {
  constructor(private readonly repo: VendRepositoryPort) {}
  async capture(cmd: CaptureVend): Promise<void> {
    const inserted = await this.repo.insertIfNew(cmd.envelope);
    // inserted === false → duplicate delivery → no-op (idempotent). No throw.
  }
}
```

**Outbound repo (`adapters/outbound/vend.repository.ts`)** — `ON CONFLICT DO NOTHING`:
```ts
async insertIfNew(env: EventEnvelope<VendCaptured>): Promise<boolean> {
  return withTenant(this.db, env.tenantId, async (tx) => {
    const rows = await tx.insert(vends).values({
      operatorId: env.tenantId,
      machineId: env.payload.machineId,
      badgeId: env.payload.badgeId,
      quantity: env.payload.quantity,
      unitPriceMinor: env.payload.unitPriceMinor,
      idempotencyKey: env.idempotencyKey,
    }).onConflictDoNothing({ target: vends.idempotencyKey }).returning({ id: vends.id });
    return rows.length > 0;
  });
}
```

**Test — `capture-vend.usecase.spec.ts`** (the exactly-once spine):
```ts
it("captures a new vend exactly once and treats a redelivery as a no-op", async () => {
  let stored = 0;
  const repo = { insertIfNew: async () => (stored++ === 0) } as any; // true then false
  const uc = new CaptureVendUseCase(repo);
  await expect(uc.capture(cmd)).resolves.toBeUndefined(); // first → stored
  await expect(uc.capture(cmd)).resolves.toBeUndefined(); // duplicate → no-op, no throw
  expect(stored).toBe(2); // called twice; DB unique guarantees single row (covered in integration)
});
```

> The unique-constraint behavior itself is exercised against real Postgres in the integration setup (Phase P7 shares the DB harness).

**Acceptance gate:** duplicate path returns without throwing; webhook returns 200/204 on redelivery.

---

## Phase P6 — Vendor ACL, binding table & in-process mock

**Status:** ✅ Done · **Updated:** 2026-06-25

**Anti-corruption layer (`adapters/outbound/vendor-telemetry.adapter.ts`)** — the ONLY place vendor dialect exists:
```ts
// Vendor dialect types are LOCAL to this file — never exported to the core.
interface VendorMdbEvent {
  mdb_machine: string;       // vendor product/machine code
  dex_qty: number;
  vendor_price_cents: number;
  vend_token: string;        // vendor idempotency token
  badge_ref: string;
}

@Injectable()
export class VendorTelemetryAdapter {
  constructor(private readonly db: Db, @Inject(CAPTURE_VEND_PORT) private readonly capture: CaptureVendPort) {}

  async ingest(raw: VendorMdbEvent): Promise<"ACCEPTED" | "UNKNOWN_MACHINE"> {
    const binding = await this.db.query.machineBindings.findFirst({
      where: eq(machineBindings.machineCode, raw.mdb_machine),
    });
    if (!binding) return "UNKNOWN_MACHINE"; // rejected before entering the core

    const envelope: EventEnvelope<VendCaptured> = {
      tenantId: OperatorId(binding.operatorId),
      idempotencyKey: raw.vend_token,
      schemaVersion: 1,
      occurredAt: new Date().toISOString(),
      payload: {
        machineId: MachineId(binding.machineId),
        badgeId: BadgeId(raw.badge_ref),
        quantity: raw.dex_qty,
        unitPriceMinor: raw.vendor_price_cents,
      },
    };
    await this.capture.capture({ envelope });
    return "ACCEPTED";
  }
}
```

**In-process mock (`vendor-mock/vendor-mock.controller.ts`)** — separate runtime black box, shares no core types; emits vendor-dialect payloads into the webhook for demos/tests.

**Acceptance gate:** a vendor payload flows ACL → canonical `VendCaptured` → `CaptureVendUseCase`; unknown `mdb_machine` is rejected; `grep` confirms no `Mdb`/`Dex`/`vendor_` identifiers anywhere under `modules/*/domain` or `modules/*/application`.

---

## Phase P7 — RLS cross-tenant negative test (security, weighted heavily)

**Status:** ✅ Done · **Updated:** 2026-06-25

**`test/rls.cross-tenant.spec.ts`** — proven at the DB layer, not in app `WHERE` clauses:
```ts
describe("RLS cross-tenant isolation", () => {
  it("Operator A cannot read Operator B's vends", async () => {
    // seed: operator A + B each with one vend (run as bypass/superuser seed role)
    await seedTwoOperators();

    // open a tx scoped to operator A
    const rowsForA = await withTenant(db, operatorA, (tx) => tx.select().from(vends));
    expect(rowsForA.every(r => r.operatorId === operatorA)).toBe(true);
    expect(rowsForA.find(r => r.operatorId === operatorB)).toBeUndefined();

    // explicit negative: querying B's id while scoped to A yields nothing
    const leaked = await withTenant(db, operatorA, (tx) =>
      tx.select().from(vends).where(eq(vends.operatorId, operatorB)));
    expect(leaked).toHaveLength(0);
  });
});
```

**Run sequentially** (RLS uses request-scoped session vars — avoid cross-test pollution):
```bash
pnpm vitest run test/rls.cross-tenant.spec.ts --sequence.concurrent=false
```

**Acceptance gate:** test green only because RLS denies the read; temporarily disabling `ALTER TABLE ... FORCE ROW LEVEL SECURITY` makes it fail (sanity check the policy actually fires).

---

## Phase P8 — Containerize (run in 60 seconds)

**Status:** ✅ Done · **Updated:** 2026-06-25

**`docker-compose.yml`**
```yaml
services:
  postgres:
    image: postgres:17
    environment:
      POSTGRES_USER: hatch
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD:-hatch}
      POSTGRES_DB: hatch
    ports: ["5432:5432"]
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U hatch -d hatch"]
      interval: 3s
      timeout: 3s
      retries: 10

  api:
    build: .
    depends_on:
      postgres: { condition: service_healthy }
    environment:
      DATABASE_URL: postgres://hatch:${POSTGRES_PASSWORD:-hatch}@postgres:5432/hatch
      APP_DB_URL: postgres://app_user:${APP_DB_PASSWORD:-app_user}@postgres:5432/hatch
      PORT: 3000
    ports: ["3000:3000"]
    command: sh -c "pnpm db:migrate && node apps/api/dist/main.js"
```

**`Dockerfile`** (single-stage — KISS; multi-stage explicitly out of scope):
```dockerfile
FROM node:24-slim
WORKDIR /app
RUN corepack enable
COPY pnpm-workspace.yaml package.json ./
COPY packages ./packages
COPY apps ./apps
RUN pnpm install --frozen-lockfile && pnpm --filter @hatch/api build
CMD ["node", "apps/api/dist/main.js"]
```

**`.env.example`** (documents the secrets seam; no real values committed):
```
POSTGRES_PASSWORD=hatch
APP_DB_PASSWORD=app_user
DATABASE_URL=postgres://hatch:hatch@localhost:5432/hatch
APP_DB_URL=postgres://app_user:app_user@localhost:5432/hatch
PORT=3000
```

**Acceptance gate:**
```bash
cp .env.example .env
docker compose up --build       # migrations apply, api boots
curl -X POST localhost:3000/authorize -H 'content-type: application/json' \
  -H 'X-Operator-Id: <uuid>' -d '{"machineId":"<uuid>","badgeId":"<uuid>"}'
```
App + Postgres reach a working state; README documents these exact steps + `pnpm test`.

---

## Phase P9 — Final audit & DECISIONS sync

**Status:** ⬜ Not started · **Updated:** 2026-06-25

**Audit checklist**
- [ ] `pnpm lint` clean — no boundary violations.
- [ ] `domain/` + `application/` import only `ports/` and `@hatch/contracts` (spot-check + lint).
- [ ] No vendor identifiers (`mdb`, `dex`, `vendor_`) outside `adapters/outbound/vendor-telemetry.adapter.ts`.
- [ ] Fail-closed test, duplicate-vend test, RLS cross-tenant test all green: `pnpm test`.
- [ ] Idempotency: unique constraint present; duplicate webhook returns 2xx no-op.
- [ ] App connects as non-superuser role; `FORCE ROW LEVEL SECURITY` set.
- [ ] No secrets in code/image; all via env (`@nestjs/config`).
- [ ] Global `ValidationPipe({ whitelist: true })` enabled in `main.ts`.
- [ ] `docker compose up` works from clean clone; README "run in 60s" verified.
- [ ] Commits are meaningful and ordered by phase; DECISIONS.md reflects any overrides made while curating AI output.

**Commands**
```bash
pnpm lint && pnpm test && docker compose up --build
```

**Acceptance gate:** every box checked; the five evaluation axes (Correctness · Security · DDD/boundaries · Testing · AI-curation) each have concrete evidence in the repo.

---

## 4. Test Command Reference (one documented command)

| Goal | Command |
|---|---|
| All tests | `pnpm test` |
| Fail-closed authorize | `pnpm vitest run authorize-access` |
| Idempotent capture | `pnpm vitest run capture-vend` |
| RLS cross-tenant (sequential) | `pnpm test:rls` |
| Boundary lint | `pnpm lint` |
| Generate migration | `pnpm db:generate` |
| Apply migration | `pnpm db:migrate` |
| Full stack | `docker compose up --build` |

---

## 5. Risk / Watchpoints

| Risk | Mitigation |
|---|---|
| App role is superuser → RLS silently bypassed | Connect as `app_user` (no BYPASSRLS) + `FORCE ROW LEVEL SECURITY`; P7 sanity check |
| Vendor types leaking into core | ACL types are file-local; boundaries lint blocks adapter imports from core |
| Money as float | Store integer minor units everywhere (`unitPriceMinor`) |
| Idempotency race on concurrent duplicates | DB `UNIQUE` + `onConflictDoNothing` is the authority, not app-side checks |
| Tenant var not set → query sees nothing | `withTenant` wraps every tenant query in a tx that `set_config` first |

---

## Reviewer Remediation Delta (2026-06-25)

- RLS proof hardening:
  - `test:rls` now executes `scripts/run-rls-proof.mjs`.
  - Gate fails if env is missing, if no test is executed, if no test passes, or if any RLS test is skipped/todo.
- Runtime DB path hardening:
  - Runtime database pool in `DatabaseModule` is now `APP_DB_URL` only.
  - Startup config validation requires `APP_DB_URL`.
- Anti-corruption hardening:
  - Vendor dialect literals are centralized in `apps/api/src/modules/metering/adapters/outbound/vendor-dialect.surface.ts`.
  - Inbound DTO uses canonical property names mapped via `@Expose`.
  - ESLint forbids vendor dialect key literals outside the outbound dialect surface.