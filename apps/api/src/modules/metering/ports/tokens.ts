export {
	CAPTURE_VEND_PORT,
	INGEST_METERING_TELEMETRY_PORT,
	VEND_REPOSITORY_PORT,
	type CaptureVendPort,
	type IngestMeteringTelemetryPort,
	type VendRepositoryPort,
} from "@hatch/contracts";

export const VEND_CAPTURE_POLICY = Symbol("VEND_CAPTURE_POLICY");

export interface VendCapturePolicyPort {
	assertCapturable(vend: { quantity: number; unitPriceMinor: number }): void;
}
