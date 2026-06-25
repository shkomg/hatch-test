import {
	AUTHORIZE_ACCESS_PORT,
	ENTITLEMENT_REPOSITORY_PORT,
} from "@hatch/contracts";
import { Module } from "@nestjs/common";

import { AuthorizeAccessUseCase } from "./application/authorize-access.usecase.js";
import { AccessController } from "./adapters/inbound/access.controller.js";
import { EntitlementRepository } from "./adapters/outbound/entitlement.repository.js";
import { BinaryEntitlementStrategy } from "./domain/binary-entitlement.strategy.js";

@Module({
	controllers: [AccessController],
	providers: [
		BinaryEntitlementStrategy,
		{
			provide: ENTITLEMENT_REPOSITORY_PORT,
			useClass: EntitlementRepository,
		},
		{
			provide: AUTHORIZE_ACCESS_PORT,
			inject: [ENTITLEMENT_REPOSITORY_PORT, BinaryEntitlementStrategy],
			useFactory: (entitlementRepository, entitlementStrategy) =>
				new AuthorizeAccessUseCase(entitlementRepository, entitlementStrategy),
		},
	],
})
export class AccessModule {}
