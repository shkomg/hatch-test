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
			useFactory: (configService: ConfigService) => {
				const connectionString = configService.get<string>("APP_DB_URL") ?? configService.get<string>("DATABASE_URL");

				if (!connectionString) {
					throw new Error("APP_DB_URL or DATABASE_URL is required");
				}

				return new Pool({ connectionString });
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
