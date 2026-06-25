## 1. Implementation Plan (NestJS, Drizzle ORM, Hexagonal Architecture)

**Context:** The assignment requires a robust, modular monolith with a strict dependency rule (core depends on nothing), multi-tenant isolation via Postgres RLS, and exactly-once processing.
**Decision:** We will use a `pnpm` workspace monorepo, NestJS for the modular structure, and Drizzle ORM for database interactions.
**Why:** Drizzle provides excellent TypeScript safety without the heavy abstraction of traditional ORMs, making it easier to execute raw SQL for setting transaction-level configuration variables required by Postgres Row-Level Security.

**Step-by-Step Execution:**

1. **Scaffolding & Infrastructure:**
* Initialize a `pnpm` workspace with two packages: `contracts` (shared kernel) and `api` (NestJS app).
* Set up `docker-compose.yml` for PostgreSQL.
* Configure Drizzle and write the initial migration script for schema creation.


2. **Shared Kernel & Database Schema:**
* Define branded IDs and domain events in `contracts`.
* Create Drizzle schemas for `operators`, `machines`, `badges`, `entitlements`, and `vends`.
* Implement strict Row-Level Security (RLS) policies in Postgres. Security must be enforced at the database level to guarantee no cross-tenant data leaks, using a session variable like `app.current_operator_id`.


3. **Core Domain & Use Cases:**
* Implement the `access` bounded context: `AuthorizeAccessUseCase` and `BinaryEntitlementStrategy`.
* Implement the `metering` bounded context: `CaptureVendUseCase` ensuring it relies on the idempotency key for exactly-once processing.
* Write unit tests for the fail-closed authorization logic.


4. **Adapters & Anti-Corruption Layer:**
* Implement Drizzle repositories (Outbound Adapters) that set the RLS context before executing queries.
* Build the `VendorTelemetryAdapter` (Anti-Corruption Layer) to map vendor dialect to our canonical domain events.
* Create HTTP Controllers (Inbound Adapters) with basic DTO validation.


5. **In-Process Mock & Integration Testing:**
* Build a lightweight internal service to simulate the vendor telemetry webhook (no separate container).
* Write the critical cross-tenant RLS negative test.
* Verify the duplicate vend capture (idempotency) test.