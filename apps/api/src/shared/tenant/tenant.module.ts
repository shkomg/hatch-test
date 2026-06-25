import { Global, Module } from "@nestjs/common";

import { OperatorIdMiddleware } from "./operator-id.middleware.js";
import { OperatorContextService } from "./operator-context.service.js";

@Global()
@Module({
  providers: [OperatorContextService, OperatorIdMiddleware],
  exports: [OperatorContextService, OperatorIdMiddleware],
})
export class TenantModule {}