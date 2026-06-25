## ADR-001: Select Drizzle ORM for persistence and RLS-first modeling

**Context:** The slice requires strict hexagonal boundaries, Postgres Row-Level Security as the tenancy guard, and DB-native idempotency behavior.

**Decision:** Use Drizzle ORM for schema, query composition, and migration alignment.

**Why:**
- Keeps DB artifacts concentrated at adapter boundaries with straightforward TypeScript types.
- Supports declarative RLS schema modeling and DB-first constraints.
- Supports native idempotency inserts with `ON CONFLICT DO NOTHING`.

**Alternatives rejected:**
- Prisma: heavier generated client surface and weaker fit for explicit RLS policy modeling in this slice.
- TypeORM: broader runtime abstraction than needed for this constrained architecture-first assignment.

## ADR-002: Use drizzle-kit for up-only migration workflow

**Context:** The assignment expects containerized startup and reproducible schema setup with minimal operational overhead.

**Decision:** Use drizzle-kit as the migration generator/runner with up-only migrations for this time-boxed scope.

**Why:**
- Maintains one schema source of truth in code.
- Works cleanly with container bootstrap (`pnpm db:migrate`) and local workflows.
- Satisfies assignment scope (up migrations only).

**Alternatives rejected:**
- Handwritten SQL-only migrations as primary source: higher drift risk from schema definitions.
- More complex migration orchestration beyond assignment scope.

## ADR-003: Use Vitest for fast monorepo testing and deterministic RLS checks

**Context:** The project needs quick unit/integration feedback plus deterministic RLS proof execution.

**Decision:** Use Vitest as the single test runner across contracts, unit tests, and integration specs.

**Why:**
- Fast TypeScript-native execution in workspace packages.
- Supports clean unit tests for core use-cases without framework-heavy harnessing.
- Supports explicit sequential execution for DB/RLS-sensitive proofs.

**Alternatives rejected:**
- Jest with extra transform/config layers for this scope.
- Split test runners by test type, which adds unnecessary complexity.

## ADR-004: Anchor behavior with explicit edge cases for fail-closed and exactly-once

**Context:** The brief emphasizes two non-negotiable behaviors: fail-closed authorization and never lose/double-count vends.

**Decision:** Treat edge cases as first-class acceptance criteria in tests and adapter contracts: dependency-down deny, duplicate no-op, concurrent duplicate no-op, and unknown machine rejection.

**Why:**
- Prevents happy-path-only correctness claims.
- Aligns implementation with monetary and safety-critical semantics.
- Keeps risk-focused behavior visible in automated checks.

**Alternatives rejected:**
- Deferring edge-case handling to future iterations.
- Handling duplicates with app-side pre-check only instead of DB authority.

## ADR-005: Tenant context is request-derived and enforced through DB session scope

**Context:** The assignment leaves tenant context transport under-specified while requiring DB-enforced isolation.

**Decision:** Resolve tenant/operator id from inbound request context and apply it transaction-locally with `SET LOCAL app.current_operator_id` via `withTenant`.

**Why:**
- Ensures RLS is the enforcement point at query time.
- Prevents reliance on manual app-layer filtering as the primary guard.
- Keeps context propagation explicit at adapter boundaries.

**Alternatives rejected:**
- Global mutable process-level tenant state.
- Sole reliance on app-side `WHERE operator_id = ?` guards.

## ADR-006: Keep vendor mock in-process and isolate vendor vocabulary at the ACL boundary

**Context:** Scope requires an in-process mock vendor and strict anti-corruption boundaries.

**Decision:** Implement mock vendor in-process for integration flow, with vendor dialect translation owned by the outbound ACL boundary, not by core domain/application.

**Why:**
- Meets scope without extra infrastructure.
- Preserves ubiquitous language purity in core layers.
- Keeps vendor coupling confined and reviewable.

**Alternatives rejected:**
- Separate vendor container for this slice (extra operational overhead).
- Sharing vendor dialect types through domain/application layers.

## ADR-007: RLS proof command must fail when proof is not executed

**Context:** The cross-tenant RLS test used conditional suite skipping when DB env vars were missing, so `pnpm test:rls` could appear successful while proving nothing.

**Decision:** Replace direct Vitest invocation with `scripts/run-rls-proof.mjs`, which requires `DATABASE_URL` and `APP_DB_URL`, runs the targeted spec with JSON reporting, and fails if there are zero executed tests, zero passed tests, or any skipped/todo tests.

**Why:** Security verification is a hard gate and must fail closed.

**Alternatives rejected:**
- Keeping conditional `describe.skip` only.
- Relying only on `--passWithNoTests=false`.

## ADR-008: Runtime DB client is APP_DB_URL-only

**Context:** Runtime database config previously allowed fallback to `DATABASE_URL`, which could route app traffic through an admin path.

**Decision:** Require `APP_DB_URL` at startup and in runtime pool construction; fail startup unless role identity is `app_user` and lacks superuser/BYPASSRLS privileges.

**Why:** Enforces least-privilege by default and prevents hidden privilege escalation through env drift.

**Alternatives rejected:**
- Soft fallback to `DATABASE_URL`.
- Runtime role downgrade mechanisms.

## ADR-009: Centralize vendor dialect keys at the ACL boundary

**Status:** Superseded by ADR-010.

**Context:** Vendor payload keys were previously referenced from multiple locations, weakening anti-corruption containment.

**Decision:** Centralize vendor dialect key literals to the outbound ACL surface and add guardrails to prevent spread.

**Why:** Keeps vendor vocabulary on the edge and mechanically auditable.

**Alternatives rejected:**
- Repeating vendor literals in inbound/mock files.
- Relying on conventions without enforcement.

## ADR-010: Enforce strict single-file vendor dialect confinement in outbound ACL

**Context:** The anti-corruption requirement demands vendor dialect terms live in exactly one outbound adapter surface.

**Decision:** Keep vendor dialect keys and translation helper in `apps/api/src/modules/metering/adapters/outbound/vendor-telemetry.adapter.ts` and keep inbound webhook DTO validation vendor-neutral.

**Why:** Makes boundary ownership explicit and prevents vocabulary leakage.

**Alternatives rejected:**
- Separate dialect surface file.
- Duplicated vendor keys in inbound adapters.

## ADR-011: Force app role security attributes on every provisioning run

**Context:** Existing roles could drift from hardened attributes when only create-if-missing logic was used.

**Decision:** Always apply the full app role baseline (`LOGIN`, `NOSUPERUSER`, `NOCREATEDB`, `NOCREATEROLE`, `NOINHERIT`, `NOBYPASSRLS`) during provisioning, plus password reset.

**Why:** Ensures repeatable least-privilege posture and remediates configuration drift.

**Alternatives rejected:**
- Create-if-missing only.
- Manual DBA correction runbooks.

## ADR-012: Rename machine binding column to external_machine_code

**Context:** `vendor_machine_code` leaked vendor vocabulary into shared schema artifacts.

**Decision:** Rename to neutral naming `external_machine_code` / `machineCode` in schema and migration artifacts.

**Why:** Preserves meaning while keeping anti-corruption boundaries clearer.

**Alternatives rejected:**
- Keep `vendor_machine_code`.
- Add dual aliases.

## ADR-013: Webhook ingress uses an explicit inbound port token

**Context:** Webhook controller previously injected a concrete ACL adapter class, tightening coupling at the boundary.

**Decision:** Introduce `IngestMeteringTelemetryPort` and `INGEST_METERING_TELEMETRY_PORT` in contracts, bind with `useExisting: VendorTelemetryAdapter`, and inject token in controller.

**Why:** Preserves seam-first inbound wiring while retaining ACL ownership of translation.

**Alternatives rejected:**
- Keep concrete adapter injection in controller.
- Move translation into inbound controller.

## ADR-014: Metering use-case invokes a domain invariant seam before persistence

**Context:** Capture flow previously persisted directly without explicit domain invariant enforcement point.

**Decision:** Add `VendCapturePolicy` seam and require `CaptureVendUseCase` to call `assertCapturable` before `insertIfNew`.

**Why:** Restores `use-case -> domain -> port` topology and centralizes invariants.

**Alternatives rejected:**
- Repository-only invariant handling.
- Controller-only DTO invariant handling.

## ADR-015: Authorize repository contract carries timeout guidance and fail-closed null semantics

**Context:** Timeout and undecidable authorization semantics were implicit.

**Decision:** Add `AuthorizeLookupOptions` and `DEFAULT_AUTHORIZE_LOOKUP_TIMEOUT_MS` to entitlement lookup contract; require undecidable outcomes to return `null` for deny-by-default behavior.

**Why:** Makes fail-closed behavior explicit at the contract seam.

**Alternatives rejected:**
- Keep timeout behavior implicit in adapter internals.
- Document timeout only in prose.

## ADR-016: Deterministic DB security-proof command seam for clean environments

**Context:** `pnpm test:rls` and default `pnpm test` had regressions where security-critical suites could depend on shell-exported env or skip silently.

**Decision:** Add shared env resolver (`scripts/test-env.mjs`) consumed by command wrappers; resolve `DATABASE_URL` and `APP_DB_URL` via layered sources (`.env.example` -> `.env` -> process env) and remove env-gated skipping from security-critical specs.

**Why:** Security-proof commands must be reproducible and fail closed by default.

**Alternatives rejected:**
- Keep conditional skips.
- Keep strict manual env export without deterministic resolver.
- Move security-critical checks off default test path.

## ADR-017: Explicit DTO seam for vendor webhook ingress validation

**Context:** Reviewer baseline found missing explicit DTO validation at the vendor webhook seam; current controller contract accepts `unknown` payload.

**Decision:** Define a dedicated inbound DTO contract (`VendorWebhookDto`) in metering inbound adapters and require controller wiring to typed `@Body()` validation at the seam.

**Why:** Makes ingress validation contractual and reviewable, while keeping translation and business semantics in ports/use-cases.

**Alternatives rejected:**
- Keep `unknown` payload and rely on downstream adapter checks only.
- Move validation into use-case logic.
- Introduce vendor dialect terms into domain/application validation types.

## ADR-018: Single Node runtime preflight sourced from .nvmrc

**Context:** Reviewer baseline found reproducibility ambiguity around Node version preflight (naming/runtime mismatch and uneven command coverage).

**Decision:** Replace hardcoded preflight with a single `.nvmrc`-driven script (`scripts/require-node-runtime.mjs`) and gate root commands (`lint`, `build`, `test`, `test:rls`, `db:*`, `start`) through it.

**Why:** Establishes one runtime source of truth and fail-fast behavior for all review-critical workflows.

**Alternatives rejected:**
- Keep hardcoded Node-major checks disconnected from `.nvmrc`.
- Gate only tests, leaving other commands non-deterministic.
- Depend on human convention (`nvm use`) without command-level enforcement.

## ADR-019: Repository-level AI curation log for stage traceability

**Context:** Reviewer baseline requested stronger traceability for AI-driven curation decisions beyond commit history and ADR prose alone.

**Decision:** Add `docs/ai-curation-log.md` with a structured template linking prompt intent, touched files, curation actions, verification evidence, and ADR references.

**Why:** Improves auditability of agent outputs and human overrides across architect/coder/sec-tester/reviewer stages.

**Alternatives rejected:**
- Rely on commit messages only.
- Scatter curation notes only across ad-hoc PR comments.
- Duplicate long-form rationale in every ADR regardless of scope.

## ADR-020: Add a composite entitlement lookup index for authorize hot path

**Context:** The authorize flow filters entitlements by operator, badge, and machine on every badge tap. Without a supporting composite index, the database can degrade toward tenant-local scans as entitlement volume grows.

**Decision:** Add a composite btree index on `entitlements(operator_id, badge_id, machine_id)` and ship it as an explicit up migration.

**Why:**
- Aligns the physical schema with the hot-path repository lookup used by authorization.
- Preserves the fail-closed semantics without paying unnecessary lookup cost under load.
- Improves the asymptotic behavior of authorize reads from scan-like growth toward indexed lookup.

**Alternatives rejected:**
- Rely on the planner to combine narrower indexes that do not match the lookup shape.
- Add app-side caching before fixing the underlying relational access path.
- Leave the path unindexed for the time-boxed slice despite it being a primary online operation.

## ADR-021: Authorize returns HTTP 200 and denies (not 4xx) on missing tenant context

**Context:** REST shape was reviewed before hand-off. NestJS defaults every `POST` to `201 Created`, so `POST /authorize` was returning `201` even though it creates nothing — it evaluates a decision. Separately, the authorize path reads tenant context from the `X-Operator-Id` header; the transport for tenant id is left under-specified by the brief.

**Decision:**
- Annotate `POST /authorize` with `@HttpCode(200)`. The endpoint always returns `200` with a body of `{ decision: "ALLOW" | "DENY", reason }` for both outcomes — a deny is a successful evaluation, not an HTTP error.
- Keep `POST /vendor/webhook` at `202 Accepted` (async telemetry ingestion; duplicate redelivery is a `202` no-op), `404` for an unbound machine, and `400` for DTO/dialect violations.
- Treat a missing/invalid `X-Operator-Id` as an undecidable authorization: the lookup throws, the use-case catches and returns `DENY/FAIL_CLOSED` (HTTP `200`), rather than a `400`. Wrongly denying a snack is recoverable; failing open is not.

**Why:**
- `200` is the semantically correct status for an evaluation endpoint that creates no resource.
- Fail-closed-by-default on absent tenant context is consistent with the platform's safety invariant and is already proven by the authorize unit tests (dependency-throw → `DENY/FAIL_CLOSED`).

**Alternatives rejected:**
- Leave the `201` default — semantically wrong and misleading to API consumers.
- Return `403/401` for a denied authorization — conflates an HTTP transport error with a domain decision.
- Return `400` when `X-Operator-Id` is missing — would expose a fail-open-shaped branch on the safety-critical path; denying is the safer default.

## ADR-022: Color-coded end-to-end demo runner for hand-off presentation

**Context:** The slice needed a fast, legible way to demonstrate every critical path live during the hand-off call without reading test source.

**Decision:** Add `apps/api/scripts/demo.mjs` (run via `pnpm demo`) — a dependency-light Node script (`pg` + global `fetch`) that fires real HTTP requests at a running stack and prints each request/response with a PASS/FAIL assertion. It covers authorize ALLOW / NOT_ENTITLED / FAIL_CLOSED, exactly-once capture (duplicate = `202` no-op, verified as one DB row), unknown-machine `404`, DTO/vendor-dialect `400`, and cross-tenant RLS isolation proven via the non-superuser `APP_DB_URL` role.

**Why:**
- Reuses the same seams as the system (HTTP in, DB out) so the demo is an honest integration check, not a mock.
- Seeds non-destructively with random ids per run; reads `DATABASE_URL`, `APP_DB_URL`, `PORT` from `.env`.
- Exits non-zero on any failed scenario, so it doubles as a smoke check.

**Alternatives rejected:**
- A Bash + `curl` + `jq` script — would need `psql` seeding and raw `SET LOCAL` for the RLS proof, duplicating logic and adding a `jq` dependency.
- A new Vitest suite — not a runnable presentation artifact and harder to narrate live.

## ADR-023: Idempotency key uniqueness is scoped per operator, and vendor key uniqueness is assumed

**Context:** A red-team probe showed that using the same idempotency key for two different vends (same operator, different machine/amount) causes the second to be silently dropped — both return `202`, but only the first row is persisted.

**Decision:** Retain the `UNIQUE(operator_id, idempotency_key)` constraint and document the assumption explicitly: the idempotency key is a vendor-supplied, globally-unique-per-vend token (equivalent to a Nayax `vend_token` or a DEX audit sequence number). A given key will never legitimately be reused for a different vend within the same operator. This is a contract property of the vendor SDK, not a defensive invariant we need to enforce in app code.

**Why:**
- The `ON CONFLICT DO NOTHING` pattern is the authoritative exactly-once spine — it is safe only when keys identify a unique event. Vendors that provide such keys by design make the assumption hold.
- Adding conflict-detection (compare stored payload vs. incoming) would be over-engineering for the in-scope slice and would require a schema extension and read-before-write.
- The correctly-behaved idempotency semantic (same key + same payload = no-op) is already tested by the duplicate-delivery test.

**Alternatives rejected:**
- Extend the unique constraint to `(operator_id, idempotency_key, machine_id)` — would break the duplicate-delivery no-op for legitimate retries on the same vend.
- Detect key reuse at the application layer with a read-before-write — adds a TOCTOU race and is over-engineering for the scope.
- Document as a known gap without a position — insufficient; this is a contract assumption that reviewers and consumers need to understand.

## ADR-024: Validate x-operator-id header format at middleware boundary

**Context:** A missing or non-UUID `x-operator-id` header propagated through the middleware as `undefined`/garbage, then threw deep inside `OperatorContextService.getOperatorId()` → unhandled `Error` → NestJS default handler → `500 Internal Server Error`. This makes the server appear broken rather than communicating a client contract violation.

**Decision:** Validate the `x-operator-id` header as a well-formed UUID at the `OperatorIdMiddleware` boundary and return `400 Bad Request` immediately if absent or malformed. Never advance to `next()` with an invalid context value.

**Why:**
- Input validation belongs at the ingress boundary (Part C of the assignment); a 500 on a client error violates that.
- A 400 is deterministic and contract-communicating; a 500 is misleading, easy to flood, and masks the actual error in monitoring.
- Note: `POST /authorize` previously had a deliberate "fail-closed on missing operator context" design (ADR-021). A 400 on a malformed/missing header is compatible — the operator cannot be identified, so the request is structurally invalid before the authorization decision is even attempted. Fail-closed behavior (DENY) is preserved for requests with a valid tenant context that fail the entitlement lookup.

**Alternatives rejected:**
- Keep the `500` and let the global exception filter handle it — communicates "server bug" not "bad client input."
- Return `401 Unauthorized` — more appropriate when a credential is present but invalid; `400` is correct when the structural contract (UUID header) is violated.

## ADR-025: Enforce badge tenant ownership at ACL boundary before vend capture

**Context:** The vendor webhook ACL resolved a machine binding (RLS-scoped to the current operator) but passed the `badgeRef` field straight through to `CaptureVendUseCase` without verifying the badge belongs to the same operator. A cross-tenant badge UUID would produce a vend row with `operator_id = A` but `badge_id` owned by operator B — a cross-tenant data integrity breach not caught by the `vends` RLS policy alone.

**Decision:** After resolving the machine binding in `VendorTelemetryAdapter.ingest()`, query the `badges` table within the same RLS-gated `withTenant` transaction for the incoming `badgeRef`. The RLS policy on `badges` (`operator_id = current_setting(...)`) naturally enforces tenant ownership — a foreign badge returns zero rows. Return `UNKNOWN_BADGE` → `404` if the badge is not found in the current operator's scope.

**Why:**
- Uses the existing RLS enforcement rather than adding a new app-layer `WHERE operator_id = ?` guard; the DB is the authority.
- Keeps the check at the adapter boundary (the only place that knows about DB rows), consistent with hexagonal architecture.
- `@IsUUID()` on `badgeRef` in the inbound DTO was also added to reject structurally invalid badge refs before they ever reach the adapter.

**Alternatives rejected:**
- Composite FK `(badge_id, operator_id)` on `vends` — would require a new migration and would surface as a DB constraint error rather than a clean 404; mixing DB enforcement with a degraded error path.
- App-side `WHERE badge.operator_id = currentOperator` guard without RLS — weakens the multi-layer defence and risks becoming the sole enforcement point over time.

## ADR-026: Add upper bounds and structural constraints to vendor webhook DTO

**Context:** Accepting arbitrarily large `quantity` (e.g. `2147483647`) and `unitPriceMinor` values creates metric-poisoning and potential integer overflow risks; unbounded string fields accept arbitrarily long payloads.

**Decision:** Add `@Max(9999)` on `quantity`, `@Max(1_000_000)` on `unitPriceMinor`, `@MaxLength(255)` on `externalMachineCode` and `idempotencyKey`, `@IsUUID()` on `badgeRef`, and `@MaxLength(64)` on `occurredAt`. All enforced at the DTO seam before any adapter logic runs.

**Why:**
- Follows the principle of validating at system boundaries (Part C). Values beyond these ceilings have no legitimate business meaning in a campus vending context.
- `@IsUUID()` on `badgeRef` makes the structural contract explicit and prevents adapter-level DB errors from malformed IDs.
- `@Max(9_999)` / `@Max(1_000_000)` are generous ceilings — no vending machine dispenses 10,000 items or prices a single item above $10,000.

**Alternatives rejected:**
- No upper bounds (status quo) — leaves the system open to metric poisoning and inadvertent overflows.
- DB-level `CHECK` constraints — valid defence-in-depth but not a substitute for early rejection at the HTTP boundary.
