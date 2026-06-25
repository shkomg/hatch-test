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

const hasDatabaseEnv = Boolean(process.env.DATABASE_URL && process.env.APP_DB_URL);
const describeIfDatabase = hasDatabaseEnv ? describe : describe.skip;

describeIfDatabase("RLS cross-tenant isolation", () => {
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
    await adminHandle.pool.end();

    expect(adminRows).toHaveLength(2);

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
});