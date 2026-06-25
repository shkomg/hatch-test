import { spawnSync } from "node:child_process";
import "./require-node-runtime.mjs";
import { resolveTestEnv } from "./test-env.mjs";

const env = resolveTestEnv(["DATABASE_URL", "APP_DB_URL"]);
const command = process.platform === "win32" ? "pnpm.cmd" : "pnpm";
const args = ["exec", "vitest", "run", "--passWithNoTests=false"];
const result = spawnSync(command, args, { stdio: "inherit", env });

if (result.status !== 0) {
  process.exit(result.status ?? 1);
}