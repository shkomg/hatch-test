import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { Test } from "@nestjs/testing";
import { Pool } from "pg";
import { describe, expect, it } from "vitest";

import { DatabaseModule } from "../src/shared/database/database.module.js";
import { requireDatabaseUrl } from "./setup-db.js";

const hasDatabaseEnv = Boolean(process.env.DATABASE_URL);
const describeIfDatabase = hasDatabaseEnv ? describe : describe.skip;

describeIfDatabase("Runtime DB role identity guard", () => {
  it("fails startup when APP_DB_URL does not connect as app_user", async () => {
    const adminDatabaseUrl = requireDatabaseUrl();
    const pool = new Pool({ connectionString: adminDatabaseUrl });
    const roleResult = await pool.query<{ roleName: string }>('select current_user as "roleName"');
    await pool.end();

    expect(roleResult.rows[0]?.roleName).not.toBe("app_user");

    @Module({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          validate: (config) => config,
          load: [() => ({ APP_DB_URL: adminDatabaseUrl })],
        }),
        DatabaseModule,
      ],
    })
    class RoleMismatchTestModule {}

    await expect(
      Test.createTestingModule({
        imports: [RoleMismatchTestModule],
      }).compile(),
    ).rejects.toThrow("APP_DB_URL role mismatch");
  });
});
