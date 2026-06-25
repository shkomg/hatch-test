import { randomUUID } from "node:crypto";

import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { schema } from "../src/shared/database/schema.js";
import { withTenant } from "../src/shared/database/tenant-context.js";
import {
  createOperatorId,
  createTestDatabase,
  resetAndMigrateDatabase,
  requireAppDatabaseUrl,
  requireDatabaseUrl,
  seedOperatorGraph,
  seedVend,
} from "./setup-db.js";

describe("RLS cross-tenant isolation", () => {
  let pool: ReturnType<typeof createTestDatabase>["pool"];
  let db: ReturnType<typeof createTestDatabase>["db"];
  let adminDatabaseUrl: string;

  beforeAll(async () => {
    adminDatabaseUrl = requireDatabaseUrl();
    const appDatabaseUrl = requireAppDatabaseUrl();
    await resetAndMigrateDatabase(adminDatabaseUrl, appDatabaseUrl);
    ({ pool, db } = createTestDatabase(appDatabaseUrl));
  });

  afterAll(async () => {
    await pool?.end();
  });

  it("operator A cannot read operator B rows", async () => {
    const operatorA = createOperatorId();
    const operatorB = createOperatorId();
    const operatorAGraph = await seedOperatorGraph(adminDatabaseUrl, operatorA);
    const operatorBGraph = await seedOperatorGraph(adminDatabaseUrl, operatorB);

    await seedVend(adminDatabaseUrl, operatorA, operatorAGraph.machineId, operatorAGraph.badgeId, "vend-a");
    await seedVend(adminDatabaseUrl, operatorB, operatorBGraph.machineId, operatorBGraph.badgeId, "vend-b");

    const adminHandle = createTestDatabase(adminDatabaseUrl);
    const adminRows = await adminHandle.db.select().from(schema.vends);
    const forceRlsResult = await adminHandle.pool.query<{ enabled: boolean }>(
      "select relforcerowsecurity as enabled from pg_class where oid = 'public.vends'::regclass",
    );
    await adminHandle.pool.end();

    expect(adminRows).toHaveLength(2);
    expect(forceRlsResult.rows[0]?.enabled).toBe(true);

    const rowsWithoutTenantContext = await db.select().from(schema.vends);
    expect(rowsWithoutTenantContext).toHaveLength(0);

    const rowsForA = await withTenant(db, operatorA, (tx) => tx.select().from(schema.vends));
    expect(rowsForA).toHaveLength(1);
    expect(rowsForA[0]?.operatorId).toBe(operatorA);
    expect(rowsForA[0]?.idempotencyKey).toBe("vend-a");

    const rowsForB = await withTenant(db, operatorB, (tx) => tx.select().from(schema.vends));
    expect(rowsForB).toHaveLength(1);
    expect(rowsForB[0]?.operatorId).toBe(operatorB);
    expect(rowsForB[0]?.idempotencyKey).toBe("vend-b");
  });

  it("sanity-checks FORCE RLS by proving owner leakage when FORCE is removed", async () => {
    const ownerProbeRole = `rls_owner_probe_${randomUUID().replace(/-/g, "").slice(0, 12)}`;
    const ownerProbePassword = `pw_${randomUUID().replace(/-/g, "")}`;
    const adminPool = new Pool({ connectionString: adminDatabaseUrl });

    let originalOwner: string | null = null;
    let probePool: Pool | null = null;

    try {
      const ownerResult = await adminPool.query<{ owner: string }>(
        "select r.rolname as owner from pg_class c join pg_roles r on r.oid = c.relowner where c.oid = 'public.vends'::regclass",
      );
      originalOwner = ownerResult.rows[0]?.owner ?? null;
      expect(originalOwner).toBeTruthy();

      await adminPool.query(`create role "${ownerProbeRole}" login nosuperuser nocreatedb nocreaterole noinherit nobypassrls password '${ownerProbePassword}'`);
      await adminPool.query(`grant usage on schema public to "${ownerProbeRole}"`);
      await adminPool.query(`grant select on table public.vends to "${ownerProbeRole}"`);
      await adminPool.query(`alter table public.vends owner to "${ownerProbeRole}"`);
      await adminPool.query("alter table public.vends force row level security");

      const ownerProbeDatabaseUrl = new URL(adminDatabaseUrl);
      ownerProbeDatabaseUrl.username = ownerProbeRole;
      ownerProbeDatabaseUrl.password = ownerProbePassword;

      probePool = new Pool({ connectionString: ownerProbeDatabaseUrl.toString() });

      const forcedCountResult = await probePool.query<{ count: string }>("select count(*) as count from public.vends");
      expect(Number(forcedCountResult.rows[0]?.count ?? 0)).toBe(0);

      await adminPool.query("alter table public.vends no force row level security");

      const notForcedCountResult = await probePool.query<{ count: string }>("select count(*) as count from public.vends");
      expect(Number(notForcedCountResult.rows[0]?.count ?? 0)).toBeGreaterThan(0);
    } finally {
      if (probePool) {
        await probePool.end();
      }

      await adminPool.query("alter table public.vends force row level security");

      if (originalOwner) {
        await adminPool.query(`alter table public.vends owner to "${originalOwner}"`);
        await adminPool.query(`reassign owned by "${ownerProbeRole}" to "${originalOwner}"`);
      }

      await adminPool.query(`drop owned by "${ownerProbeRole}"`);
      await adminPool.query(`drop role if exists "${ownerProbeRole}"`);
      await adminPool.end();
    }
  });
});