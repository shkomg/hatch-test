## Tools selection and argumentation

## 1. Database Access Layer: Selection of Drizzle ORM
We selected **Drizzle ORM** over Prisma and TypeORM for this project. This choice was driven entirely by the non-negotiable requirements of Hexagonal Architecture and robust Row-Level Security (RLS).

### Justification:
* **Preserving Domain Purity:** Hexagonal architecture mandates that the `domain/` layer must remain pure and free of database-vendor dependencies. Unlike Prisma (which generates heavy, monolithic types that leak into application layers), Drizzle uses modular, standard TypeScript objects. This allowed us to keep all database schema definitions isolated strictly inside `adapters/outbound/postgres/`, mapping them to pure domain aggregates through clean outbound ports.
* **Declarative RLS As Code:** The requirements state that multi-tenant isolation must be enforced at the database layer via RLS. Drizzle is the only modern ORM that supports declarative Postgres RLS policies natively in TypeScript code via `pgPolicy()`. This eliminates the risk of silent failures caused by drift between the application schema and hand-written raw SQL migration scripts.
* **Zero-Overhead Idempotency:** To support the `CaptureVendUseCase` requirement of a `UNIQUE` idempotency key with a fail-safe no-op, Drizzle allows us to write performant `ON CONFLICT DO NOTHING` SQL clauses natively within type-safe insert statements.

## 2. Migration Tooling: Drizzle-Kit
We selected **drizzle-kit** as our migration runner. 
* **Docker Composition Lifecycle:** It integrates flawlessly into our multi-stage Docker environment. Migrations are automatically generated from our TypeScript code and executed during the Docker container's bootstrap phase via an inline `npm run db:migrate` command, fulfilling the "run in 60 seconds" criteria.

## 3. Test Runner: Vitest
We selected **Vitest** over Jest as our test runner.

### Justification:
* **Decoupled Architecture Verification:** Vitest allowed us to verify our Hexagonal 'Dependency Rule' efficiently. Our `domain/` and `application/` unit tests execute with absolute zero framework overhead, verifying use-case policies (like the `BinaryEntitlementStrategy` fail-closed path) purely via mocked port interfaces.
* **Native TypeScript Integration:** Vitest eliminates the fragile compilation layers traditionally associated with Jest (`ts-jest`), allowing instant type evaluation across our monorepo workspaces and shared `contracts` kernel.
* **Deterministic Isolation for RLS Smoke Tests:** Because Postgres RLS testing relies heavily on request-scoped database sessions, concurrent data mutations can pollute transactional context. Vitest allows us to isolate our cross-tenant negative smoke tests sequentially, validating that Postgres securely denies access to unauthorized tenant records under strict user-story simulations.


# User Stories & Edge Cases

**Context:** We need to account for the full spectrum of system behaviors, prioritizing the two non-negotiable rules: fail-closed authorization and exactly-once vend capture.
**Decision:** Implementation will be driven by the following user stories, ensuring edge and margin cases are handled explicitly at the domain boundary.

**Access Context (Authorize):**

* **Happy Path:** As an entitled user, when I tap my badge at a machine, the system verifies my active entitlement and commands a dispense.
* **Edge Case (Fail-Closed):** As a user, if the authorization service cannot reach the database or times out, the system denies the dispense to prevent unrecoverable loss of goods.
* **Edge Case (Unauthorized):** As a user with an inactive or revoked badge, when I tap the machine, the system denies the dispense and logs an audited denial.
* **Margin Case (Cross-Tenant Badge):** As an operator, if a badge belonging to Operator B is tapped at my machine, the RLS policy prevents the system from reading the badge, resulting in a clean denial and logging an unrecognized badge.

**Metering Context (Vend Capture):**

* **Happy Path:** As the system, when a valid vend event is received from the vendor webhook, I record it exactly once for future billing.
* **Edge Case (Duplicate Delivery):** As the system, when the vendor network retries and delivers the exact same vend event (identical idempotency key), I treat the operation as a successful no-op and return a 200/204 to acknowledge receipt without double-counting.
* **Margin Case (Concurrent Duplicates):** As the system, if two identical vend events arrive at the exact same millisecond, the database's `UNIQUE` constraint on the idempotency key rejects the second transaction, ensuring data integrity.
* **Margin Case (Unknown Machine):** As the system, if telemetry arrives for a machine not mapped in the anti-corruption binding table, the event is rejected before entering the core domain.

---

# Unclarified Design & Architecture Assumptions

**Context:** The brief leaves certain operational mechanisms ambiguous, particularly around vendor integration and tenant resolution.
**Decision:** I have made the following defensible assumptions to keep the scope contained while maintaining architectural purity.

**Assumption 1: Tenant Context Resolution**

* **Ambiguity:** How does the inbound HTTP request know which operator context to apply for the RLS policy?
* **Resolution:** For this 4-hour slice, the inbound HTTP requests (e.g., the telemetry webhook) will include a header (e.g., `X-Operator-Id` or a specific API key) that an HTTP middleware extracts. This ID is then passed down to the Outbound Adapter layer to `SET LOCAL app.current_operator_id` in the database transaction, activating the RLS boundaries.

**Assumption 2: Vendor Mock Architecture**

* **Ambiguity:** The brief states "in-process mock vendor — no separate container" but requires an external vendor flow.
* **Resolution:** I will implement a `MockVendorModule` within the NestJS application. It will run in the same Node process but will communicate with the core system purely through the public HTTP inbound ports (or simulated local HTTP calls). It will not share any code, types, or direct service injections with the core application, acting as a logical "black box" that happens to share the same runtime.

**Assumption 3: The Binding Table Location**

* **Ambiguity:** Where does the binding table (mapping vendor machine IDs to our canonical machine IDs) live?
* **Resolution:** The binding table is exclusively owned by the `VendorTelemetryAdapter`. The core domain is entirely unaware of it. When the webhook receives a payload, the adapter queries this table, translates the payload into a canonical `VendCaptured` event, and passes it to the `CaptureVendUseCase` through the inbound port.

**Assumption 4: "Sync Deadline" and Unsettled States**

* **Ambiguity:** The glossary mentions "Unsettled" states for dropped consumption.
* **Resolution:** As explicitly noted in the brief, this is out of scope for the 4-hour slice. The current implementation assumes all authorized dispenses result in a eventually-delivered vend telemetry event. Reconciling missed events is deferred to a future background worker.

---

## ADR-007: RLS proof command must fail when proof is not executed

**Context:** The cross-tenant RLS test used conditional suite skipping when DB env vars were missing, so `pnpm test:rls` could appear successful while proving nothing.

**Decision:** Replace direct Vitest invocation with `scripts/run-rls-proof.mjs`, which requires `DATABASE_URL` and `APP_DB_URL`, runs the targeted spec with JSON reporting, and fails if there are zero executed tests, zero passed tests, or any skipped/todo tests.

**Why:** RLS verification is a security gate, not an optional smoke test. The command must be self-verifying and fail-closed.

**Alternatives rejected:**
- Keeping conditional `describe.skip` only: still allows silent pass when env is absent.
- Relying only on `--passWithNoTests=false`: does not catch skipped suites where tests are discovered but not executed.

## ADR-008: Runtime DB client is APP_DB_URL-only

**Context:** The runtime database module previously fell back from `APP_DB_URL` to `DATABASE_URL`, which could accidentally connect the app with the admin/superuser path and bypass intended least-privilege execution.

**Decision:** Require `APP_DB_URL` in runtime app startup (`ConfigModule.forRoot(validate)`), and in the runtime `DatabaseModule` pool factory. Remove any runtime fallback to `DATABASE_URL`, and fail startup unless `current_user` is exactly `app_user` with non-superuser/no-BYPASSRLS attributes.

**Why:** Enforces non-superuser data path by default and prevents hidden privilege escalation from env drift.

**Alternatives rejected:**
- Soft fallback to `DATABASE_URL`: unsafe by default and easy to misconfigure.
- Implicit role downgrade at runtime: adds complexity and still depends on initial privileged connectivity.

## ADR-009: Vendor dialect keys centralized to one outbound ACL surface

**Status:** Superseded by ADR-010.

**Context:** Vendor payload key names (`mdb_machine`, `dex_qty`, etc.) were present in multiple files (inbound DTOs and mock module), weakening anti-corruption guarantees.

**Decision:** Centralize vendor dialect key literals in one outbound file: `apps/api/src/modules/metering/adapters/outbound/vendor-telemetry.adapter.ts`. Keep any vendor-to-canonical mapping helper in this same adapter file, and block vendor dialect literals elsewhere via ESLint.

**Why:** Keeps vendor vocabulary on the ACL rim and makes violations mechanically detectable during lint.

**Alternatives rejected:**
- Allowing repeated vendor literals in inbound/mock code: increases leakage risk over time.
- Runtime-only convention without lint enforcement: drift-prone and review-dependent.

## ADR-010: Enforce strict single-file vendor dialect confinement in outbound ACL

**Context:** The anti-corruption requirement states the vendor dialect must live in exactly one outbound adapter surface. The prior shape split dialect artifacts across `vendor-dialect.surface.ts` and inbound webhook DTO/controller imports, which made the boundary less strict even though literals were centralized.

**Decision:** Move the vendor dialect keys, webhook DTO shape, and vendor-to-canonical mapping helper into one file: `apps/api/src/modules/metering/adapters/outbound/vendor-telemetry.adapter.ts`. Inbound webhook code now imports only canonical seams from that adapter file and no longer carries a separate vendor dialect file.

**Why:** This makes the anti-corruption boundary mechanically obvious and single-homed: one outbound adapter owns the translation vocabulary, reducing leakage risk and review ambiguity.

**Alternatives rejected:**
- Keeping a separate `vendor-dialect.surface.ts`: still split the dialect across files and references.
- Duplicating vendor keys in inbound DTO/controller: directly violates strict confinement.

## ADR-011: Force app role security attributes on every provisioning run

**Context:** Provisioning previously created hardened role attributes only when a role did not exist. Existing roles were only password-reset, allowing drift in security-critical attributes over time.

**Decision:** Make provisioning always execute a full `ALTER ROLE` baseline for the app role (LOGIN, NOSUPERUSER, NOCREATEDB, NOCREATEROLE, NOINHERIT, NOBYPASSRLS) along with password reset, after create-if-missing.

**Why:** Ensures repeatable least-privilege posture and prevents legacy or manually edited role settings from bypassing intended tenancy security controls.

**Alternatives rejected:**
- Create-if-missing only: does not remediate drift on existing environments.
- Manual DBA runbooks for role correction: non-deterministic and easy to miss in CI/local bootstrap flows.

## ADR-012: Rename machine binding column to external_machine_code

**Context:** We previously used `vendor_machine_code` for the machine binding primary key. That name leaks vendor-specific wording into shared database artifacts (`schema.ts`, migration SQL, snapshot metadata), while we now enforce stricter anti-corruption confinement where vendor vocabulary is single-homed in the outbound ACL adapter file.

**Decision:** Rename the binding column and field to neutral naming: `external_machine_code` / `machineCode` in schema, migration, and migration metadata.

**Why:** Preserves technical meaning (external system machine identifier) without carrying `vendor_` vocabulary across shared infrastructure files, keeping the dialect boundary clearer and reviewer interpretation stricter.

**Alternatives rejected:**
- Keeping `vendor_machine_code`: semantically fine, but weaker under strict anti-corruption review criteria.
- Introducing dual aliases in DB: adds complexity and migration noise for no functional gain.