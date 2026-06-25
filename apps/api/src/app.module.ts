import { Module, NestModule, MiddlewareConsumer } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";

import { AccessModule } from "./modules/access/access.module.js";
import { MeteringModule } from "./modules/metering/metering.module.js";
import { DatabaseModule } from "./shared/database/database.module.js";
import { OperatorIdMiddleware } from "./shared/tenant/operator-id.middleware.js";
import { TenantModule } from "./shared/tenant/tenant.module.js";
import { VendorMockModule } from "./vendor-mock/vendor-mock.module.js";

function validateEnvironment(config: Record<string, unknown>): Record<string, unknown> {
  if (!config.APP_DB_URL) {
    throw new Error("APP_DB_URL is required");
  }

  return config;
}

@Module({
  imports: [ConfigModule.forRoot({ isGlobal: true, validate: validateEnvironment }), TenantModule, DatabaseModule, AccessModule, MeteringModule, VendorMockModule],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(OperatorIdMiddleware).forRoutes("*");
  }
}
