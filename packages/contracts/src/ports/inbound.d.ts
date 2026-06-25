import type { AuthorizeAccess, CaptureVend } from "../commands.js";
export interface MeteringTelemetryIngress {
    externalMachineCode: string;
    badgeRef: string;
    quantity: number;
    unitPriceMinor: number;
    idempotencyKey: string;
    occurredAt?: string;
}
export type MeteringTelemetryIngressResult = "ACCEPTED" | "UNKNOWN_MACHINE" | "UNKNOWN_BADGE" | "INVALID_PAYLOAD";
export interface AuthorizeResult {
    decision: "ALLOW" | "DENY";
    reason: string;
}
export interface AuthorizeAccessPort {
    authorize(command: AuthorizeAccess): Promise<AuthorizeResult>;
}
export interface CaptureVendPort {
    capture(command: CaptureVend): Promise<void>;
}
export interface IngestMeteringTelemetryPort {
    ingest(payload: unknown): Promise<MeteringTelemetryIngressResult>;
}
