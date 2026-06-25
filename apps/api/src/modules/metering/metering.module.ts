import { CAPTURE_VEND_PORT, VEND_REPOSITORY_PORT } from "@hatch/contracts";
import { Module } from "@nestjs/common";

import { CaptureVendUseCase } from "./application/capture-vend.usecase.js";
import { VendorWebhookController } from "./adapters/inbound/vendor-webhook.controller.js";
import { VendRepository } from "./adapters/outbound/vend.repository.js";
import { VendorTelemetryAdapter } from "./adapters/outbound/vendor-telemetry.adapter.js";

@Module({
	controllers: [VendorWebhookController],
	providers: [
		VendorTelemetryAdapter,
		{
			provide: VEND_REPOSITORY_PORT,
			useClass: VendRepository,
		},
		{
			provide: CAPTURE_VEND_PORT,
			inject: [VEND_REPOSITORY_PORT],
			useFactory: (vendRepository) => new CaptureVendUseCase(vendRepository),
		},
	],
	exports: [VendorTelemetryAdapter],
})
export class MeteringModule {}
