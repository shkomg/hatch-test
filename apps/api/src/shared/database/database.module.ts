import { Global, Module } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

import { schema } from "./schema.js";

export const DATABASE_POOL = Symbol("DATABASE_POOL");
export const DATABASE_CLIENT = Symbol("DATABASE_CLIENT");

@Global()
@Module({
	providers: [
		{
			provide: DATABASE_POOL,
			inject: [ConfigService],
			useFactory: async (configService: ConfigService) => {
				const connectionString = configService.get<string>("APP_DB_URL");

				if (!connectionString) {
					throw new Error("APP_DB_URL is required for the runtime database client");
				}

				const expectedRole = "app_user";

				const pool = new Pool({ connectionString });
				const result = await pool.query<{
					roleName: string;
					rolsuper: boolean;
					rolbypassrls: boolean;
				}>(
					"select current_user as \"roleName\", rolsuper, rolbypassrls from pg_roles where rolname = current_user",
				);

				const role = result.rows[0];

				if (!role) {
					await pool.end();
					throw new Error("Unable to verify current database role for APP_DB_URL");
				}

				if (role.roleName !== expectedRole) {
					await pool.end();
					throw new Error(`APP_DB_URL role mismatch: expected ${expectedRole}, got ${role.roleName}`);
				}

				if (role.rolsuper || role.rolbypassrls) {
					await pool.end();
					throw new Error("APP_DB_URL must use a non-superuser role without BYPASSRLS");
				}

				return pool;
			},
		},
		{
			provide: DATABASE_CLIENT,
			inject: [DATABASE_POOL],
			useFactory: (pool: Pool) => drizzle(pool, { schema }),
		},
	],
	exports: [DATABASE_POOL, DATABASE_CLIENT],
})
export class DatabaseModule {}
