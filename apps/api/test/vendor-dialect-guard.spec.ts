import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

const SRC_ROOT = join(process.cwd(), "apps/api/src");
const ACL_FILE_SUFFIX = "modules/metering/adapters/outbound/vendor-telemetry.adapter.ts";
const DIALECT_LITERALS = [
  "mdb_machine",
  "dex_qty",
  "vendor_price_cents",
  "vend_token",
  "badge_ref",
] as const;
const NON_TS_GUARD_FILES = [
  join(process.cwd(), "apps/api/migrations/0000_smiling_forge.sql"),
  join(process.cwd(), "apps/api/migrations/meta/0000_snapshot.json"),
  join(process.cwd(), "README.md"),
];

function getTypeScriptFiles(dir: string): string[] {
  const entries = readdirSync(dir, { withFileTypes: true });
  const files: string[] = [];

  for (const entry of entries) {
    const fullPath = join(dir, entry.name);

    if (entry.isDirectory()) {
      files.push(...getTypeScriptFiles(fullPath));
      continue;
    }

    if (entry.isFile() && fullPath.endsWith(".ts")) {
      files.push(fullPath);
    }
  }

  return files;
}

describe("vendor dialect literals guard", () => {
  it("keeps vendor dialect literals only in outbound ACL adapter file", () => {
    const violations: string[] = [];

    for (const filePath of getTypeScriptFiles(SRC_ROOT)) {
      if (filePath.endsWith(ACL_FILE_SUFFIX)) {
        continue;
      }

      const content = readFileSync(filePath, "utf8");

      for (const token of DIALECT_LITERALS) {
        if (content.includes(token)) {
          violations.push(`${filePath}: ${token}`);
        }
      }
    }

    expect(violations).toEqual([]);
  });

  it("keeps vendor dialect literals out of selected SQL/docs artifacts", () => {
    const violations: string[] = [];

    for (const filePath of NON_TS_GUARD_FILES) {
      const content = readFileSync(filePath, "utf8");

      for (const token of DIALECT_LITERALS) {
        if (content.includes(token)) {
          violations.push(`${filePath}: ${token}`);
        }
      }
    }

    expect(violations).toEqual([]);
  });
});
