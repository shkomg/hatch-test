import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";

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

    const rowsForA = await withTenant(db, operatorA, (tx) => tx.select().from(schema.vends));
    expect(rowsForA).toHaveLength(1);
    expect(rowsForA[0]?.operatorId).toBe(operatorA);

    const leaked = await withTenant(db, operatorA, (tx) =>
      tx.select().from(schema.vends).where(eq(schema.vends.operatorId, operatorB)),
    );
    expect(leaked).toHaveLength(0);
  });
});