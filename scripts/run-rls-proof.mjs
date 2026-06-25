import { mkdirSync, readFileSync, rmSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { spawnSync } from "node:child_process";

const requiredEnv = ["DATABASE_URL", "APP_DB_URL"];
const missing = requiredEnv.filter((name) => !process.env[name]);

if (missing.length > 0) {
  throw new Error(`RLS proof requires ${missing.join(", ")} to be set`);
}

const outputPath = resolve(".tmp", "rls-proof-vitest.json");
mkdirSync(dirname(outputPath), { recursive: true });

const command = process.platform === "win32" ? "pnpm.cmd" : "pnpm";
const args = [
  "exec",
  "vitest",
  "run",
  "apps/api/test/rls.cross-tenant.spec.ts",
  "--sequence.concurrent=false",
  "--passWithNoTests=false",
  "--reporter=json",
  `--outputFile=${outputPath}`,
];

const result = spawnSync(command, args, { stdio: "inherit", env: process.env });

if (result.status !== 0) {
  process.exit(result.status ?? 1);
}

const json = JSON.parse(readFileSync(outputPath, "utf8"));
rmSync(outputPath, { force: true });

const total = Number(json.numTotalTests ?? 0);
const passed = Number(json.numPassedTests ?? 0);
const skipped = Number(json.numPendingTests ?? 0) + Number(json.numTodoTests ?? 0);

if (total < 1) {
  throw new Error("RLS proof failed: no tests were executed");
}

if (passed < 1) {
  throw new Error("RLS proof failed: no tests passed");
}

if (skipped > 0) {
  throw new Error(`RLS proof failed: skipped/todo tests detected (${skipped})`);
}

console.log(`RLS proof verified: ${passed}/${total} tests passed with zero skipped`);
