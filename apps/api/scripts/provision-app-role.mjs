/* global process, URL */

import pg from "pg";

const { Pool } = pg;

function requireEnv(name) {
  const value = process.env[name];

  if (!value) {
    throw new Error(`${name} is required`);
  }

  return value;
}

function assertSafeRoleName(roleName) {
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(roleName)) {
    throw new Error("APP_DB_URL username must be a valid Postgres role identifier");
  }
}

async function provisionAppRole() {
  const adminDatabaseUrl = requireEnv("DATABASE_URL");
  const appDatabaseUrl = requireEnv("APP_DB_URL");

  const appUrl = new URL(appDatabaseUrl);
  const roleName = appUrl.username || "app_user";
  const password = appUrl.password;

  if (!password) {
    throw new Error("APP_DB_URL must include a password");
  }

  assertSafeRoleName(roleName);

  const pool = new Pool({ connectionString: adminDatabaseUrl });
  const escapedPassword = password.replace(/'/g, "''");

  try {
    await pool.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '${roleName}') THEN
          EXECUTE format('CREATE ROLE %I NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT', '${roleName}');
        END IF;
      END
      $$;
    `);

    await pool.query(`ALTER ROLE "${roleName}" RESET ALL`);

    await pool.query(
      `ALTER ROLE "${roleName}" WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS NOREPLICATION PASSWORD '${escapedPassword}'`,
    );
    await pool.query(`GRANT USAGE ON SCHEMA public TO "${roleName}"`);
    await pool.query(`GRANT USAGE ON SCHEMA drizzle TO "${roleName}"`);
    await pool.query(
      `GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "operators", "machines", "badges", "entitlements", "vends", "machine_bindings" TO "${roleName}"`,
    );
  } finally {
    await pool.end();
  }
}

void provisionAppRole();
