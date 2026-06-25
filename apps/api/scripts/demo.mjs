/* global process, fetch, console */

// Hatch presentation demo.
//
// Runs a sequence of real HTTP requests against a RUNNING stack
// (docker compose up) and prints request/response for each scenario,
// asserting the expected behavior. Non-destructive: every scenario seeds
// fresh rows under random operator/machine/badge ids.
//
//   pnpm demo
//
// Requires DATABASE_URL (admin/superuser, for seeding), APP_DB_URL
// (least-privilege app role, for the RLS proof) and PORT. These are read
// from the repo-root .env (falling back to .env.example), then process.env.

import { randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import pg from "pg";

const { Pool } = pg;

// --- environment ----------------------------------------------------------

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");

function parseEnvFile(filePath) {
  const values = {};
  if (!existsSync(filePath)) {
    return values;
  }
  for (const line of readFileSync(filePath, "utf8").split(/\r?\n/u)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) {
      continue;
    }
    const separator = trimmed.indexOf("=");
    if (separator <= 0) {
      continue;
    }
    values[trimmed.slice(0, separator).trim()] = trimmed.slice(separator + 1).trim();
  }
  return values;
}

const env = {
  ...parseEnvFile(resolve(repoRoot, ".env.example")),
  ...parseEnvFile(resolve(repoRoot, ".env")),
  ...process.env,
};

function requireEnv(name) {
  const value = env[name];
  if (!value) {
    throw new Error(`${name} is required (set it in .env or the environment)`);
  }
  return value;
}

const adminUrl = requireEnv("DATABASE_URL");
const appUrl = requireEnv("APP_DB_URL");
const port = requireEnv("PORT");
const baseUrl = `http://localhost:${port}`;

// --- pretty printing ------------------------------------------------------

const c = {
  reset: "\u001b[0m",
  bold: "\u001b[1m",
  dim: "\u001b[2m",
  red: "\u001b[31m",
  green: "\u001b[32m",
  yellow: "\u001b[33m",
  blue: "\u001b[34m",
  cyan: "\u001b[36m",
};

let passed = 0;
let failed = 0;

function heading(title) {
  console.log(`\n${c.bold}${c.blue}━━ ${title} ${"━".repeat(Math.max(0, 56 - title.length))}${c.reset}`);
}

function printResult(ok, detail) {
  if (ok) {
    passed += 1;
    console.log(`   ${c.green}✓ PASS${c.reset} ${c.dim}${detail}${c.reset}`);
  } else {
    failed += 1;
    console.log(`   ${c.red}✗ FAIL${c.reset} ${detail}`);
  }
}

function printExchange(method, path, headers, requestBody, status, responseBody) {
  const operator = headers["x-operator-id"];
  console.log(`   ${c.cyan}${method} ${path}${c.reset}${operator ? `  ${c.dim}x-operator-id: ${operator}${c.reset}` : ""}`);
  if (requestBody !== undefined) {
    console.log(`   ${c.dim}→ ${JSON.stringify(requestBody)}${c.reset}`);
  }
  const statusColor = status >= 200 && status < 300 ? c.green : c.yellow;
  const bodyText = responseBody === undefined || responseBody === "" ? "(no body)" : JSON.stringify(responseBody);
  console.log(`   ${statusColor}← ${status}${c.reset} ${c.dim}${bodyText}${c.reset}`);
}

// --- http helper ----------------------------------------------------------

const callLog = [];

function short(id) {
  return typeof id === "string" ? id.slice(0, 8) : "—";
}

function formatMinor(minorUnits) {
  return (minorUnits / 100).toFixed(2);
}

async function call(method, path, { operatorId, body } = {}) {
  const headers = { "content-type": "application/json" };
  if (operatorId) {
    headers["x-operator-id"] = operatorId;
  }
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  let parsed;
  try {
    parsed = text ? JSON.parse(text) : "";
  } catch {
    parsed = text;
  }
  callLog.push({ method, path, operatorId, body, status: response.status, response: parsed });
  printExchange(method, path, headers, body, response.status, parsed);
  return { status: response.status, body: parsed };
}

// --- fixture: seeded topology (admin / superuser bypasses RLS) ------------

const admin = new Pool({ connectionString: adminUrl });

// A small but realistic two-operator topology. Labels live in the demo for
// readability; ids and vendor machine codes live in the DB. A per-run tag keeps
// the globally-unique vendor codes from colliding across repeated demo runs.
function buildFixtureSpec() {
  const runTag = randomUUID().slice(0, 6).toUpperCase();
  return [
    {
      label: "Acme Vending",
      id: randomUUID(),
      machines: [
        { label: "Lobby-01", id: randomUUID(), code: `ACME-MDB-001-${runTag}` },
        { label: "Gym-02", id: randomUUID(), code: `ACME-MDB-002-${runTag}` },
      ],
      badges: [
        { label: "badge-active", id: randomUUID(), active: true },
        { label: "badge-inactive", id: randomUUID(), active: false },
        { label: "badge-unlinked", id: randomUUID(), active: true },
      ],
      entitlements: [
        { badge: "badge-active", machine: "Lobby-01", active: true },
        { badge: "badge-active", machine: "Gym-02", active: true },
        { badge: "badge-inactive", machine: "Lobby-01", active: true },
      ],
    },
    {
      label: "Globex Vending",
      id: randomUUID(),
      machines: [{ label: "Cafe-01", id: randomUUID(), code: `GLOBEX-MDB-001-${runTag}` }],
      badges: [{ label: "badge-b", id: randomUUID(), active: true }],
      entitlements: [{ badge: "badge-b", machine: "Cafe-01", active: true }],
    },
  ];
}

function machineOf(operator, label) {
  return operator.machines.find((machine) => machine.label === label);
}

function badgeOf(operator, label) {
  return operator.badges.find((badge) => badge.label === label);
}

async function seedFixture(operators) {
  for (const operator of operators) {
    await admin.query("insert into operators (id) values ($1)", [operator.id]);
    for (const machine of operator.machines) {
      await admin.query("insert into machines (id, operator_id) values ($1, $2)", [machine.id, operator.id]);
      await admin.query(
        "insert into machine_bindings (external_machine_code, operator_id, machine_id) values ($1, $2, $3)",
        [machine.code, operator.id, machine.id],
      );
    }
    for (const badge of operator.badges) {
      await admin.query("insert into badges (id, operator_id, active) values ($1, $2, $3)", [
        badge.id,
        operator.id,
        badge.active,
      ]);
    }
    for (const entitlement of operator.entitlements) {
      await admin.query(
        "insert into entitlements (operator_id, badge_id, machine_id, active) values ($1, $2, $3, $4)",
        [operator.id, badgeOf(operator, entitlement.badge).id, machineOf(operator, entitlement.machine).id, entitlement.active],
      );
    }
  }
}

// Runs a query as the least-privilege app role with a tenant context set, so
// Postgres RLS scopes the result to a single operator.
async function queryAsOperator(pool, operatorId, sqlText, params = []) {
  const client = await pool.connect();
  try {
    await client.query("begin");
    await client.query("select set_config('app.current_operator_id', $1, true)", [operatorId]);
    const result = await client.query(sqlText, params);
    await client.query("commit");
    return result.rows;
  } finally {
    client.release();
  }
}

async function printSeedHierarchy(operators) {
  heading("Seeded data · operator → assets");
  const operatorIds = operators.map((operator) => operator.id);

  const machines = (
    await admin.query("select id, operator_id from machines where operator_id = any($1)", [operatorIds])
  ).rows;
  const bindings = (
    await admin.query("select external_machine_code, machine_id from machine_bindings where operator_id = any($1)", [
      operatorIds,
    ])
  ).rows;
  const badges = (
    await admin.query("select id, operator_id, active from badges where operator_id = any($1)", [operatorIds])
  ).rows;
  const entitlements = (
    await admin.query(
      "select operator_id, badge_id, machine_id, active from entitlements where operator_id = any($1)",
      [operatorIds],
    )
  ).rows;

  const codeByMachine = new Map(bindings.map((row) => [row.machine_id, row.external_machine_code]));
  const labelByMachine = new Map();
  const labelByBadge = new Map();
  for (const operator of operators) {
    for (const machine of operator.machines) {
      labelByMachine.set(machine.id, machine.label);
    }
    for (const badge of operator.badges) {
      labelByBadge.set(badge.id, badge.label);
    }
  }

  for (const operator of operators) {
    console.log(`\n   ${c.bold}${operator.label}${c.reset} ${c.dim}(operator ${short(operator.id)})${c.reset}`);

    const operatorMachines = machines.filter((machine) => machine.operator_id === operator.id);
    console.log(`   ${c.cyan}├─ machines (${operatorMachines.length})${c.reset}`);
    operatorMachines.forEach((machine, index) => {
      const branch = index === operatorMachines.length - 1 ? "└" : "├";
      console.log(
        `   ${c.cyan}│  ${branch}─${c.reset} ${labelByMachine.get(machine.id) ?? "?"} ` +
          `${c.dim}[${codeByMachine.get(machine.id) ?? "no binding"}] (${short(machine.id)})${c.reset}`,
      );
    });

    const operatorBadges = badges.filter((badge) => badge.operator_id === operator.id);
    console.log(`   ${c.cyan}├─ badges (${operatorBadges.length})${c.reset}`);
    operatorBadges.forEach((badge, index) => {
      const branch = index === operatorBadges.length - 1 ? "└" : "├";
      const state = badge.active ? `${c.green}active${c.reset}` : `${c.yellow}inactive${c.reset}`;
      console.log(
        `   ${c.cyan}│  ${branch}─${c.reset} ${labelByBadge.get(badge.id) ?? "?"} ${state} ${c.dim}(${short(badge.id)})${c.reset}`,
      );
    });

    const operatorEntitlements = entitlements.filter((entitlement) => entitlement.operator_id === operator.id);
    console.log(`   ${c.cyan}└─ entitlements (${operatorEntitlements.length})${c.reset}`);
    operatorEntitlements.forEach((entitlement, index) => {
      const branch = index === operatorEntitlements.length - 1 ? "└" : "├";
      const badgeLabel = labelByBadge.get(entitlement.badge_id) ?? short(entitlement.badge_id);
      const machineLabel = labelByMachine.get(entitlement.machine_id) ?? short(entitlement.machine_id);
      const badgeActive = operatorBadges.find((badge) => badge.id === entitlement.badge_id)?.active;
      const verdict = !entitlement.active
        ? `${c.yellow}deny (entitlement off)${c.reset}`
        : !badgeActive
          ? `${c.yellow}deny (badge inactive)${c.reset}`
          : `${c.green}allowed${c.reset}`;
      console.log(`   ${c.cyan}   ${branch}─${c.reset} ${badgeLabel} → ${machineLabel}  ${verdict}`);
    });
  }
}

// --- scenarios ------------------------------------------------------------

async function scenarioAuthorizeAllow(operator) {
  heading("Authorize · ALLOW (active entitlement)");
  const machine = machineOf(operator, "Lobby-01");
  const badge = badgeOf(operator, "badge-active");
  const res = await call("POST", "/authorize", { operatorId: operator.id, body: { machineId: machine.id, badgeId: badge.id } });
  printResult(
    res.status === 200 && res.body?.decision === "ALLOW",
    "active badge on an entitled machine returns 200 ALLOW",
  );
}

async function scenarioAuthorizeDenyInactive(operator) {
  heading("Authorize · DENY (inactive badge)");
  const machine = machineOf(operator, "Lobby-01");
  const badge = badgeOf(operator, "badge-inactive");
  const res = await call("POST", "/authorize", { operatorId: operator.id, body: { machineId: machine.id, badgeId: badge.id } });
  printResult(
    res.status === 200 && res.body?.decision === "DENY" && res.body?.reason === "NOT_ENTITLED",
    "inactive badge returns 200 DENY/NOT_ENTITLED",
  );
}

async function scenarioAuthorizeDenyUnknown(operator) {
  heading("Authorize · DENY (unentitled badge)");
  const machine = machineOf(operator, "Gym-02");
  const badge = badgeOf(operator, "badge-unlinked");
  const res = await call("POST", "/authorize", { operatorId: operator.id, body: { machineId: machine.id, badgeId: badge.id } });
  printResult(
    res.status === 200 && res.body?.decision === "DENY" && res.body?.reason === "NOT_ENTITLED",
    "badge with no entitlement returns 200 DENY/NOT_ENTITLED",
  );
}

async function scenarioAuthorizeFailClosed(operator) {
  heading("Authorize · FAIL-CLOSED (decision cannot be made)");
  const machine = machineOf(operator, "Lobby-01");
  const badge = badgeOf(operator, "badge-active");
  // No tenant context (missing x-operator-id): the lookup cannot run, so the
  // use-case must deny rather than dispense. Never fail open.
  const res = await call("POST", "/authorize", { body: { machineId: machine.id, badgeId: badge.id } });
  printResult(
    res.status === 200 && res.body?.decision === "DENY" && res.body?.reason === "FAIL_CLOSED",
    "undecidable request returns 200 DENY/FAIL_CLOSED (never fail open)",
  );
}

async function scenarioCaptureExactlyOnce(operator) {
  heading("Capture · exactly-once (duplicate redelivery = no-op)");
  const machine = machineOf(operator, "Lobby-01");
  const badge = badgeOf(operator, "badge-active");
  const payload = {
    externalMachineCode: machine.code,
    badgeRef: badge.id,
    quantity: 1,
    unitPriceMinor: 150,
    idempotencyKey: `vend-${randomUUID()}`,
  };

  const first = await call("POST", "/vendor/webhook", { operatorId: operator.id, body: payload });
  const second = await call("POST", "/vendor/webhook", { operatorId: operator.id, body: payload });

  const countResult = await admin.query("select count(*)::int as n from vends where idempotency_key = $1", [
    payload.idempotencyKey,
  ]);
  const rowCount = countResult.rows[0]?.n;
  console.log(`   ${c.dim}DB rows for idempotency key: ${rowCount}${c.reset}`);
  printResult(
    first.status === 202 && second.status === 202 && rowCount === 1,
    "duplicate delivery returns 202 and persists exactly one vend",
  );
}

async function scenarioCaptureUnknownMachine(operator) {
  heading("Capture · unknown machine binding");
  const badge = badgeOf(operator, "badge-active");
  const res = await call("POST", "/vendor/webhook", {
    operatorId: operator.id,
    body: {
      externalMachineCode: "ACME-MDB-UNBOUND",
      badgeRef: badge.id,
      quantity: 1,
      unitPriceMinor: 150,
      idempotencyKey: `vend-${randomUUID()}`,
    },
  });
  printResult(res.status === 404, "unbound machine code returns 404");
}

async function scenarioCaptureBadDto(operator) {
  heading("Capture · invalid DTO (missing field)");
  const badge = badgeOf(operator, "badge-active");
  const res = await call("POST", "/vendor/webhook", {
    operatorId: operator.id,
    body: { badgeRef: badge.id, quantity: 1, unitPriceMinor: 150, idempotencyKey: `vend-${randomUUID()}` },
  });
  printResult(res.status === 400, "payload missing externalMachineCode returns 400");
}

async function scenarioCaptureVendorDialect(operator) {
  heading("Capture · raw vendor dialect rejected at the seam");
  const res = await call("POST", "/vendor/webhook", {
    operatorId: operator.id,
    body: { mdb_machine: "x", dex_qty: 1, vendor_price_cents: 150, vend_token: "t", badge_ref: randomUUID() },
  });
  printResult(res.status === 400, "untranslated vendor dialect returns 400 (anti-corruption boundary)");
}

async function scenarioFleetTelemetry(operatorA, operatorB) {
  heading("Capture · fleet telemetry (additional vends for the report)");
  const captures = [
    { operator: operatorA, machine: "Lobby-01", badge: "badge-active", quantity: 2, unitPriceMinor: 150 },
    { operator: operatorA, machine: "Gym-02", badge: "badge-active", quantity: 1, unitPriceMinor: 200 },
    { operator: operatorB, machine: "Cafe-01", badge: "badge-b", quantity: 3, unitPriceMinor: 125 },
  ];

  let allAccepted = true;
  for (const capture of captures) {
    const machine = machineOf(capture.operator, capture.machine);
    const badge = badgeOf(capture.operator, capture.badge);
    const res = await call("POST", "/vendor/webhook", {
      operatorId: capture.operator.id,
      body: {
        externalMachineCode: machine.code,
        badgeRef: badge.id,
        quantity: capture.quantity,
        unitPriceMinor: capture.unitPriceMinor,
        idempotencyKey: `vend-${randomUUID()}`,
      },
    });
    allAccepted = allAccepted && res.status === 202;
  }
  printResult(allAccepted, "additional fleet vends captured (202) across both operators");
}

async function scenarioRlsCrossTenant(operatorA, operatorB) {
  heading("RLS · cross-tenant isolation (DB layer)");
  const aCount = (await admin.query("select count(*)::int as n from vends where operator_id = $1", [operatorA.id])).rows[0]?.n;
  const bCount = (await admin.query("select count(*)::int as n from vends where operator_id = $1", [operatorB.id])).rows[0]?.n;

  const app = new Pool({ connectionString: appUrl });
  try {
    const noContext = (
      await app.query("select count(*)::int as n from vends where operator_id = any($1)", [[operatorA.id, operatorB.id]])
    ).rows[0]?.n;
    console.log(`   ${c.dim}app_user, no tenant context → ${noContext} rows visible${c.reset}`);

    const scopedToA = await queryAsOperator(app, operatorA.id, "select operator_id from vends");
    const onlyA = scopedToA.every((row) => row.operator_id === operatorA.id);
    console.log(
      `   ${c.dim}app_user, context = ${operatorA.label} → ${scopedToA.length} of ${aCount} own vend(s); ${operatorB.label}'s ${bCount} invisible${c.reset}`,
    );
    printResult(
      noContext === 0 && scopedToA.length === aCount && onlyA && bCount > 0,
      `${operatorA.label} sees only its own fleet; ${operatorB.label}'s vends are invisible`,
    );
  } finally {
    await app.end();
  }
}

// --- closing report -------------------------------------------------------

async function printFinalReport(operators) {
  heading("Closing report · recorded telemetry & fleet rollup");

  // 1) Authorize attempts — tracked in-memory; not persisted in this slice
  //    (an audit log is out of scope per ASSIGNMENT.md).
  const authorizeAttempts = callLog.filter((entry) => entry.path === "/authorize");
  console.log(
    `\n   ${c.bold}Authorize attempts${c.reset} ${c.dim}(in-memory; decisions are not persisted — audit log out of scope)${c.reset}`,
  );
  for (const entry of authorizeAttempts) {
    const decision = entry.response?.decision ?? "—";
    const reason = entry.response?.reason ?? "";
    const tone = decision === "ALLOW" ? c.green : c.yellow;
    console.log(
      `   ${tone}${decision.padEnd(5)}${c.reset} ${c.dim}op=${short(entry.operatorId)} machine=${short(entry.body?.machineId)} badge=${short(entry.body?.badgeId)} → ${reason} (${entry.status})${c.reset}`,
    );
  }

  // 2) Vendor-like fleet report — read back as each operator (RLS-scoped via
  //    the least-privilege app role), grouped by machine / vendor code.
  const app = new Pool({ connectionString: appUrl });
  try {
    for (const operator of operators) {
      const labelByMachine = new Map(operator.machines.map((machine) => [machine.id, machine.label]));
      const rows = await queryAsOperator(
        app,
        operator.id,
        `select v.machine_id,
                mb.external_machine_code as code,
                count(*)::int as vends,
                sum(v.quantity)::int as units,
                sum(v.quantity * v.unit_price_minor)::int as revenue_minor
         from vends v
         left join machine_bindings mb on mb.machine_id = v.machine_id
         group by v.machine_id, mb.external_machine_code
         order by code`,
      );

      const fleetVends = rows.reduce((sum, row) => sum + row.vends, 0);
      const fleetUnits = rows.reduce((sum, row) => sum + row.units, 0);
      const fleetRevenue = rows.reduce((sum, row) => sum + row.revenue_minor, 0);

      console.log(
        `\n   ${c.bold}${operator.label}${c.reset} ${c.dim}(operator ${short(operator.id)})${c.reset} — fleet: ${fleetVends} vends · ${fleetUnits} units · ${formatMinor(fleetRevenue)}`,
      );
      console.log(`   ${c.dim}   machine (vendor code)          vends  units    revenue${c.reset}`);
      if (rows.length === 0) {
        console.log(`   ${c.dim}   (no vends recorded)${c.reset}`);
      }
      for (const row of rows) {
        const name = labelByMachine.get(row.machine_id) ?? short(row.machine_id);
        const label = `${name} [${row.code ?? "—"}]`.padEnd(30);
        console.log(
          `   ${c.cyan}   ${label}${c.reset} ${String(row.vends).padStart(4)}  ${String(row.units).padStart(5)}   ${formatMinor(row.revenue_minor).padStart(8)}`,
        );
      }
    }
  } finally {
    await app.end();
  }

  // 3) Raw recorded vends (metered telemetry) — admin view scoped to this run.
  const operatorIds = operators.map((operator) => operator.id);
  const vendRows = (
    await admin.query(
      `select operator_id, machine_id, badge_id, quantity, unit_price_minor, idempotency_key, captured_at
       from vends where operator_id = any($1) order by captured_at`,
      [operatorIds],
    )
  ).rows;
  console.log(`\n   ${c.bold}Recorded vends (metered telemetry, this run)${c.reset} — ${vendRows.length} row(s)`);
  for (const vend of vendRows) {
    console.log(
      `   ${c.dim}op=${short(vend.operator_id)} machine=${short(vend.machine_id)} badge=${short(vend.badge_id)} qty=${vend.quantity} @ ${formatMinor(vend.unit_price_minor)} key=${vend.idempotency_key.slice(0, 18)}…${c.reset}`,
    );
  }
}

// --- runner ---------------------------------------------------------------

async function main() {
  console.log(`${c.bold}Hatch demo${c.reset} ${c.dim}→ ${baseUrl}${c.reset}`);

  try {
    await fetch(`${baseUrl}/`).catch(() => {
      throw new Error(`API not reachable at ${baseUrl}. Start it first: docker compose up --build`);
    });
  } catch (error) {
    console.error(`\n${c.red}${error.message}${c.reset}`);
    await admin.end();
    process.exit(1);
  }

  const operators = buildFixtureSpec();
  const [operatorA, operatorB] = operators;

  await seedFixture(operators);
  await printSeedHierarchy(operators);

  const scenarios = [
    () => scenarioAuthorizeAllow(operatorA),
    () => scenarioAuthorizeDenyInactive(operatorA),
    () => scenarioAuthorizeDenyUnknown(operatorA),
    () => scenarioAuthorizeFailClosed(operatorA),
    () => scenarioCaptureExactlyOnce(operatorA),
    () => scenarioCaptureUnknownMachine(operatorA),
    () => scenarioCaptureBadDto(operatorA),
    () => scenarioCaptureVendorDialect(operatorA),
    () => scenarioFleetTelemetry(operatorA, operatorB),
    () => scenarioRlsCrossTenant(operatorA, operatorB),
  ];

  for (const scenario of scenarios) {
    await scenario();
  }

  await printFinalReport(operators);

  await admin.end();

  console.log(`\n${c.bold}Summary:${c.reset} ${c.green}${passed} passed${c.reset}, ${failed > 0 ? c.red : c.dim}${failed} failed${c.reset}`);
  process.exit(failed > 0 ? 1 : 0);
}

main().catch(async (error) => {
  console.error(`\n${c.red}${error.stack ?? error.message}${c.reset}`);
  await admin.end().catch(() => {});
  process.exit(1);
});
