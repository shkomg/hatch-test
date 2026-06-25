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
const REPO_ROOT = process.cwd();
const NARRATIVE_DOC_EXCLUSIONS = new Set([
  "ASSIGNMENT.md",
  "DECISIONS.md",
  "PLAN.md",
]);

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

function getFilesByExtension(dir: string, extensions: string[]): string[] {
  const entries = readdirSync(dir, { withFileTypes: true });
  const files: string[] = [];

  for (const entry of entries) {
    const fullPath = join(dir, entry.name);

    if (entry.isDirectory()) {
      files.push(...getFilesByExtension(fullPath, extensions));
      continue;
    }

    if (entry.isFile() && extensions.some((ext) => fullPath.endsWith(ext))) {
      files.push(fullPath);
    }
  }

  return files;
}

function getGuardedNonTsFiles(): string[] {
  const migrationFiles = getFilesByExtension(join(REPO_ROOT, "apps/api/migrations"), [".sql", ".json"]);
  const markdownFiles = getFilesByExtension(REPO_ROOT, [".md"]).filter((path) => {
    const normalized = path.replace(`${REPO_ROOT}/`, "");

    if (normalized.startsWith(".github/")) {
      return false;
    }

    return !NARRATIVE_DOC_EXCLUSIONS.has(normalized);
  });

  return [...migrationFiles, ...markdownFiles];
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

  it("keeps vendor dialect literals out of migrations and guarded docs artifacts", () => {
    const violations: string[] = [];

    for (const filePath of getGuardedNonTsFiles()) {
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
