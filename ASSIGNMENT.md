The role this tests, in one paragraph

You'd be a senior engineer building a multi-tenant platform **AI-first**: an architect owns the design, you drive AI coding agents against a hard spec, and you are the rigorous human check that every line is **correct, secure, tested, and DDD-clean**. This assignment is a miniature of that job. We care far less about how much you typed and far more about **how you reason about boundaries, how you keep AI output correct and secure, and how you decide things on your own.**

## 1. Rules of engagement (read these first)

- **AI tooling is mandatory, not optional.** Build this **with agentic coding tools — Claude Code and/or Codex.** We want to see you *drive* agents and *curate* their output. A hand-typed submission misses the point of the role. We read your commit history and `DECISIONS.md` for how you drove and curated the agents — no separate write-up required.
- **Use a light development harness.** We expect a disciplined loop — **short plan → test-driven implementation on the critical paths → verify before claiming done.** Leave evidence in the repo: a brief plan note, meaningful commits, and tests runnable via one documented command. We are evaluating the *process*, not just the final diff.
- **Build from scratch.** No starter repo. You design the monorepo, the shared kernel, the schema, and the containers yourself. Reach for a sensible, modern stack.
- **Autonomy is part of the test.** This brief is **deliberately under-specified in places.** We will **not** answer design or process questions during the assignment. Resolve ambiguity yourself, and record every assumption and trade-off in **`DECISIONS.md`** (short ADR-style entries: *context → decision → why → alternatives rejected*). "I asked a clarifying question and waited" is the wrong move here; "I made a defensible call and wrote down why" is the right one.
- **Time-box — hard ~4 hours.** Budget roughly: **~3h build** (slice + RLS + idempotent capture + Docker) · **~1h** plan, tests, `DECISIONS.md`, README. Scaffolding is cheap with agents; spend judgment on **boundaries, the RLS proof, duplicate-safe vend capture, and fail-closed authorize.** **Do not add scope beyond §3** — a small, correct slice beats a broad, leaky one.
- **Confidentiality.** Keep terminology neutral and generic. There is no "right" company domain here — treat "Hatch" as a clean-room product.

## 2. The domain — "Hatch": a campus cashless-vending platform

Hatch lets organizations turn ordinary **vending machines** into **access-controlled, metered, multi-operator** stations. An employee taps a **badge** (an opaque id — no names, no PII) at a machine; if they're **entitled**, the machine **dispenses**; the **vend** is metered and recorded exactly once so it can be billed and reported.

The platform is **multi-tenant**: each **operator** (a company running a fleet of machines) sees only its own machines, badges, and vends. Machines talk to the platform through a **third-party vending-telemetry vendor** (think a Nayax / Cantaloupe-style cloud, or an MDB/DEX controller) whose data model is *not* ours — it speaks `machine`, `MDB`, `vend events`, `DEX audit`, vendor product codes. **Their dialect must never reach our domain.** Translating that vocabulary into ours at the boundary — so the core stays vendor-agnostic — is the **anti-corruption layer** (*a single adapter that maps the vendor's terms to your canonical model and back; the domain never imports a vendor type*).

**Glossary (canonical / ubiquitous language):**

| Term | Meaning |
|---|---|
| **Operator** (tenant) | A company running a fleet of machines. Tenant isolation boundary. |
| **Machine** | A vending machine. Belongs to one operator. |
| **Badge** | An opaque credential id presented at a machine. **Non-PII.** |
| **Entitlement** | Whether a badge may use a machine (or machine-group). V1 strategy is **binary** (allowed / not). |
| **Authorize** | The decision: tap → allowed? → command dispense, or deny. |
| **Vend** | A single dispense event = the metered consumption (this is money). |
| **Unsettled** | A machine dispensed (or claims to) but its vend never arrived/synced within a deadline — a *dropped-consumption* sensor. *(Domain concept — not in the 4h slice.)* |
| **Operator Export** | A **pull-only, read-only** API operators poll for their vends/telemetry, secured by a **per-operator scoped API key.** *(Domain concept — not in the 4h slice.)* |

**The core flow (happy path):**

```
badge tap ─▶ Authorize (online) ─▶ entitled? ─┬─ yes ─▶ command Dispense ─▶ Vend captured ─▶ recorded exactly-once ─▶ exportable
                                              └─ no  ─▶ Deny (audited), machine stays locked
```

**Two non-negotiable behaviors** (these are where naive designs break — design for them explicitly):

1. **Fail-closed authorization.** If the authorize decision can't be made (dependency down, ambiguous), the machine **does not dispense.** Wrongly denying a snack is a minor annoyance; wrongly dispensing is unrecoverable. No "fail open."
2. **Never lose or double-count a vend.** A vend is money. It must be recorded **exactly once** even through retries and duplicate delivery. The vendor *will* redeliver the same vend.

## 2a. Required stack

Non-negotiable — build on this:

| Concern | Technology |
|---|---|
| Language | **TypeScript** (Node.js) |
| Framework | **NestJS — modular monolith** (one app, one module per bounded context) |
| Database | **PostgreSQL** (with Row-Level Security) |
| Packaging | **Docker + docker-compose** |
| Monorepo | your choice (e.g. pnpm workspaces / Turborepo) |

ORM vs. query builder, migration tool, and test runner are **your** calls — make them and justify them in `DECISIONS.md`.

## 2b. Desired architecture — Domain-Driven Design, hexagonal

We are explicitly evaluating **DDD in practice**, applied **proportionally** — a full hexagon where the logic is rich, light structure where it's plain CRUD. The target shape:

- **Modular monolith.** One NestJS app; **one module per bounded context** (`access`, `metering`), each internally layered as a hexagon. Modules collaborate through the shared kernel and ports — never by reaching into each other's internals.
- **The dependency rule.** `domain/` and `application/` are pure and depend **only inward** — on `ports/` and the shared kernel. They never import an adapter, an ORM entity, an HTTP/DTO type, or a vendor SDK. **Adapters depend on the core; the core never depends on an adapter.**
- **Ports & adapters.** *Inbound (driving)* adapters — HTTP controllers, the vendor webhook — invoke use-cases through **inbound ports**. *Outbound (driven)* adapters — the Postgres repository, the vendor anti-corruption layer — are invoked *by* the core through **outbound ports**.
- **Shared kernel (`contracts`).** A separate workspace package holding the ubiquitous language: branded ids, value objects, canonical events/commands, the event envelope, and the port interfaces. **Design this first.**
- **Anti-corruption layer.** The vendor's dialect (`MDB`, `DEX`, vendor product codes) is translated to canonical terms in **exactly one adapter**, via a binding table. The domain never learns the vendor's language.
- **Tenancy.** Postgres **RLS** enforces operator isolation at the data layer.

> **4-hour scope:** the diagram shows the *target platform* shape. For this assignment build **authorize + vend capture** end-to-end only — skip Export, `DataSourceResolver`, and other adapters not needed for the slice.

```mermaid
flowchart LR
  subgraph IN["Inbound adapters (driving)"]
    AC["AccessController<br/>POST /authorize"]
    VH["VendorWebhook<br/>telemetry in"]
    EX["ExportController<br/><i>out of scope</i>"]
  end

  subgraph CORE["Application + Domain — pure, depends only inward"]
    direction TB
    PIN{{"inbound ports"}}
    UC["Use-cases<br/>AuthorizeAccessUseCase · CaptureVendUseCase"]
    DOM["Domain<br/>Entitlement · Vend · EntitlementStrategy"]
    POUT{{"outbound ports"}}
    PIN --> UC --> DOM
    UC --> POUT
  end

  subgraph OUT["Outbound adapters (driven)"]
    REPO["PostgresRepository<br/>RLS per operator"]
    ACL["VendorTelemetryAdapter<br/>anti-corruption layer"]
  end

  KER["contracts — shared kernel<br/>ids · events · envelope · ports"]

  AC --> PIN
  VH --> ACL --> PIN
  POUT --> REPO --> PG[("PostgreSQL")]
  POUT --> ACL
  ACL -. translates dialect .-> VND["3rd-party vendor (mock)"]
  KER -. imported by every layer .- CORE

  classDef core fill:#eef,stroke:#557,color:#223;
  class CORE,UC,DOM,PIN,POUT core;
```

> **Read the arrows:** an adapter pointing *into* the core is correct; any import from the core *out* to an adapter (or a vendor type in the domain) is a boundary violation — and exactly what we look for.

## 3. What to build (~4 hours)

> Build **one clean vertical slice**, not a broad shallow app. Two bounded contexts: **`access`** (authorize) and **`metering`** (capture vends). **§3 is the complete assignment** — nothing else is expected.

### Minimum bar (what we score)

A submission that meets **all** of the below is complete:

| Must have | Why |
|---|---|
| `docker compose up` → app + Postgres running | Runnable proof |
| `contracts` kernel + hexagonal `access` + `metering` | DDD / boundaries |
| `AuthorizeAccessUseCase` + `BinaryEntitlementStrategy`, **fail-closed** + test | Safety default |
| Vendor ACL + in-process mock + binding table | Anti-corruption |
| `CaptureVendUseCase` + `UNIQUE` idempotency key, **duplicate = no-op** + test | Exactly-once spine |
| Postgres **RLS** + **one cross-tenant negative test** at the DB layer | Proven isolation |
| DTO validation on inbound HTTP; secrets from env | Baseline security |
| `DECISIONS.md`, README, meaningful commits | Process + autonomy |

*Explicitly out of scope:* Operator Export, `DataSourceResolver`, out-of-order vends, `down` migrations, multi-stage/non-root Docker, CI/Terraform, outbox/`Unsettled` sensor.

### Part A — Core domain slice (NestJS, hexagonal DDD)

- A **NestJS modular monolith** structured as a **hexagon**: per module, separate `domain/`, `application/` (use-cases), `ports/`, and `adapters/{inbound,outbound}/`. **The `domain/` and `application/` layers may import only `ports/` and your shared kernel — never an adapter, a DB client, or a vendor SDK.** *(Proportional structure is fine — don't over-layer thin CRUD.)*
- Your **own shared-kernel / `contracts` package**: branded ids, the **canonical events & commands**, an **event envelope** (tenant id, idempotency key, schema version, timestamp), and **port interfaces**. Design this *first* — keep it minimal but real.
- An **`access`** context with an `AuthorizeAccessUseCase` and a **swappable entitlement policy** (Strategy pattern): ship a `BinaryEntitlementStrategy`. The use-case depends on a port, never on the strategy's internals. **Fail-closed when the decision cannot be made** — test this path.
- A **vendor anti-corruption-layer adapter**: translates the vendor dialect into your canonical `VendCaptured` event via a **binding table**. Provide an **in-process mock vendor** — no separate container.

### Part B — Data & one reliability guarantee (Postgres)

- **PostgreSQL** with **multi-tenant Row-Level Security.** Tenant context is set per-request; **RLS enforces isolation** — not hand-filtered `WHERE operator_id = ?` in app code alone.
- **Idempotent vend capture:** dedupe by a **`UNIQUE` idempotency key** before business state changes; reprocessing the same vend is a **no-op**. **Test the duplicate path** — this matters more than extra endpoints.
- **Migration(s) runnable in the container** (`up` is enough).

### Part C — Security (we weight this heavily)

- **One cross-tenant negative test** — operator A cannot read operator B's rows, asserted at the **RLS layer**.
- **No secrets in code or images** — credentials from env / a secrets seam.
- **Input validation** on inbound HTTP you build (DTO validation, parameterized queries/ORM).

### Part D — Containerize it

- **`docker compose up`** brings NestJS + Postgres to a working state (mock vendor **in-process**). Migrations apply on start or via a documented one-liner.
- A **Dockerfile** for the NestJS app.
- README: **"run in 60 seconds"** + how to run tests.

## 4. Deliverables & submission

A git repo (history intact — we read the commits) containing:

- The working system (`docker compose up`), with `README` run/test instructions.
- **`DECISIONS.md`** — your assumptions and trade-offs (ADR-style), including notable points where you curated or overrode the AI agents.
- Evidence of the harness: a short plan note and meaningful commits. Tests must pass locally via one documented command.

Send the repo link plus a 5–10 line note on what you'd do next on the live call.

## 5. How we evaluate

Five axes, each scored 1–5: **Correctness · Security · DDD/boundary cleanliness · Testing · AI-curation & autonomy.** Commit hygiene and `DECISIONS.md` weigh directly on the last axis.