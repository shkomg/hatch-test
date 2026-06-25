import {
	CAPTURE_VEND_PORT,
	INGEST_METERING_TELEMETRY_PORT,
	VEND_REPOSITORY_PORT,
} from "@hatch/contracts";
import { Module } from "@nestjs/common";

import { CaptureVendUseCase } from "./application/capture-vend.usecase.js";
import { VendorWebhookController } from "./adapters/inbound/vendor-webhook.controller.js";
import { VendRepository } from "./adapters/outbound/vend.repository.js";
import { VendorTelemetryAdapter } from "./adapters/outbound/vendor-telemetry.adapter.js";
import { StructuralVendCapturePolicy } from "./domain/vend-capture-policy.js";
import { VEND_CAPTURE_POLICY } from "./ports/tokens.js";

@Module({
	controllers: [VendorWebhookController],
	providers: [
		VendorTelemetryAdapter,
		StructuralVendCapturePolicy,
		{
			provide: INGEST_METERING_TELEMETRY_PORT,
			useExisting: VendorTelemetryAdapter,
		},
		{
			provide: VEND_CAPTURE_POLICY,
			useExisting: StructuralVendCapturePolicy,
		},
		{
			provide: VEND_REPOSITORY_PORT,
			useClass: VendRepository,
		},
		{
			provide: CAPTURE_VEND_PORT,
			inject: [VEND_REPOSITORY_PORT, VEND_CAPTURE_POLICY],
			useFactory: (vendRepository, vendCapturePolicy) =>
				new CaptureVendUseCase(vendRepository, vendCapturePolicy),
		},
	],
	exports: [INGEST_METERING_TELEMETRY_PORT],
})
export class MeteringModule {}
