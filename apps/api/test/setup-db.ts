import { randomUUID } from "node:crypto";

import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Pool } from "pg";

import { schema } from "../src/shared/database/schema.js";
import { withTenant } from "../src/shared/database/tenant-context.js";

export function requireDatabaseUrl(): string {
  const databaseUrl = process.env.DATABASE_URL;

  if (!databaseUrl) {
    throw new Error("DATABASE_URL is required for integration tests");
  }

  return databaseUrl;
}

export function requireAppDatabaseUrl(): string {
  const appDatabaseUrl = process.env.APP_DB_URL;

  if (!appDatabaseUrl) {
    throw new Error("APP_DB_URL is required for integration tests");
  }

  return appDatabaseUrl;
}

export async function provisionAppRole(
  adminDatabaseUrl = requireDatabaseUrl(),
  appDatabaseUrl = requireAppDatabaseUrl(),
): Promise<void> {
  const adminPool = new Pool({ connectionString: adminDatabaseUrl });
  const appUrl = new URL(appDatabaseUrl);
  const appRole = appUrl.username || "app_user";
  const appPassword = appUrl.password;

  if (!appPassword) {
    throw new Error("APP_DB_URL must include a password for app role provisioning");
  }

  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(appRole)) {
    throw new Error("APP_DB_URL username must be a valid Postgres role identifier");
  }

  const escapedPassword = appPassword.replace(/'/g, "''");

  try {
    await adminPool.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '${appRole}') THEN
          EXECUTE format('CREATE ROLE %I NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT', '${appRole}');
        END IF;
      END
      $$;
    `);

    await adminPool.query(`ALTER ROLE "${appRole}" RESET ALL`);
    await adminPool.query(
      `ALTER ROLE "${appRole}" WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS NOREPLICATION PASSWORD '${escapedPassword}'`,
    );
    await adminPool.query(`GRANT USAGE ON SCHEMA public TO "${appRole}"`);
    await adminPool.query(`GRANT USAGE ON SCHEMA drizzle TO "${appRole}"`);
    await adminPool.query(
      `GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "operators", "machines", "badges", "entitlements", "vends", "machine_bindings" TO "${appRole}"`,
    );
  } finally {
    await adminPool.end();
  }
}

export function createTestDatabase(databaseUrl = requireAppDatabaseUrl()) {
  const pool = new Pool({ connectionString: databaseUrl });
  const db = drizzle(pool, { schema });

  return { pool, db };
}

export async function migrateTestDatabase(databaseUrl = requireDatabaseUrl()): Promise<void> {
  const { pool, db } = createTestDatabase(databaseUrl);

  try {
    await migrate(db, {
      migrationsFolder: new URL("../migrations", import.meta.url).pathname,
    });
  } finally {
    await pool.end();
  }
}

export async function resetAndMigrateDatabase(
  adminDatabaseUrl = requireDatabaseUrl(),
  appDatabaseUrl = requireAppDatabaseUrl(),
): Promise<void> {
  const lockPool = new Pool({ connectionString: adminDatabaseUrl });

  try {
    await lockPool.query("select pg_advisory_lock(874231)");
    await resetPublicSchema(adminDatabaseUrl);
    await migrateTestDatabase(adminDatabaseUrl);
    await provisionAppRole(adminDatabaseUrl, appDatabaseUrl);
  } finally {
    await lockPool.query("select pg_advisory_unlock(874231)");
    await lockPool.end();
  }
}

export async function resetPublicSchema(databaseUrl = requireDatabaseUrl()): Promise<void> {
  const pool = new Pool({ connectionString: databaseUrl });

  try {
    await pool.query("drop schema if exists drizzle cascade");
    await pool.query("drop schema public cascade");
    await pool.query("create schema public");
    await pool.query("grant all on schema public to public");
    await pool.query("grant all on schema public to hatch");
  } finally {
    await pool.end();
  }
}

export function createOperatorId(): string {
  return randomUUID();
}

export async function seedOperatorGraph(databaseUrl: string, operatorId: string) {
  const { pool, db } = createTestDatabase(databaseUrl);
  const machineId = randomUUID();
  const badgeId = randomUUID();

  try {
    await withTenant(db, operatorId, async (tx) => {
      await tx.insert(schema.operators).values({ id: operatorId });
      await tx.insert(schema.machines).values({ id: machineId, operatorId });
      await tx.insert(schema.badges).values({ id: badgeId, operatorId, active: true });
      await tx.insert(schema.entitlements).values({
        operatorId,
        badgeId,
        machineId,
        active: true,
      });
    });
  } finally {
    await pool.end();
  }

  return { machineId, badgeId };
}


export async function seedVend(databaseUrl: string, operatorId: string, machineId: string, badgeId: string, idempotencyKey: string) {
  const { pool, db } = createTestDatabase(databaseUrl);

  try {
    await withTenant(db, operatorId, async (tx) => {
      await tx.insert(schema.vends).values({
        operatorId,
        machineId,
        badgeId,
        quantity: 1,
        unitPriceMinor: 150,
        idempotencyKey,
      });
    });
  } finally {
    await pool.end();
  }
}

export async function seedMachineBinding(databaseUrl: string, operatorId: string, machineId: string, machineCode: string) {
  const { pool, db } = createTestDatabase(databaseUrl);

  try {
    await withTenant(db, operatorId, async (tx) => {
      await tx.insert(schema.machineBindings).values({
        operatorId,
        machineId,
        machineCode,
      });
    });
  } finally {
    await pool.end();
  }
}

export async function setBadgeActive(databaseUrl: string, operatorId: string, badgeId: string, active: boolean) {
  const { pool, db } = createTestDatabase(databaseUrl);

  try {
    await withTenant(db, operatorId, async (tx) => {
      await tx.update(schema.badges).set({ active }).where(eq(schema.badges.id, badgeId));
    });
  } finally {
    await pool.end();
  }
}