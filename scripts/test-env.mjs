import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

function parseEnvFile(filePath) {
  const values = {};
  const raw = readFileSync(filePath, "utf8");

  for (const line of raw.split(/\r?\n/u)) {
    const trimmed = line.trim();

    if (!trimmed || trimmed.startsWith("#")) {
      continue;
    }

    const separator = trimmed.indexOf("=");

    if (separator <= 0) {
      continue;
    }

    const key = trimmed.slice(0, separator).trim();
    const value = trimmed.slice(separator + 1).trim();
    values[key] = value;
  }

  return values;
}

export function resolveTestEnv(requiredKeys = []) {
  const cwd = process.cwd();
  const dotenvPath = resolve(cwd, ".env");
  const envExamplePath = resolve(cwd, ".env.example");

  const layered = {
    ...(existsSync(envExamplePath) ? parseEnvFile(envExamplePath) : {}),
    ...(existsSync(dotenvPath) ? parseEnvFile(dotenvPath) : {}),
    ...process.env,
  };

  const missing = requiredKeys.filter((name) => !layered[name]);

  if (missing.length > 0) {
    throw new Error(`Missing required env keys for tests: ${missing.join(", ")}`);
  }

  return layered;
}