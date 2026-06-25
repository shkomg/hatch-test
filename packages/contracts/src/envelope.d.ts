import type { OperatorId } from "./ids.js";
export interface EventEnvelope<TPayload> {
    tenantId: OperatorId;
    idempotencyKey: string;
    schemaVersion: number;
    occurredAt: string;
    payload: TPayload;
}
