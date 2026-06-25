import type { EventEnvelope } from "../envelope.js";
import type { VendCaptured } from "../events.js";
import type { BadgeId, MachineId } from "../ids.js";
export interface AuthorizeLookupOptions {
    timeoutMs: number;
}
export declare const DEFAULT_AUTHORIZE_LOOKUP_TIMEOUT_MS = 3000;
export interface EntitlementRecord {
    active: boolean;
}
export interface EntitlementRepositoryPort {
    findActive(badgeId: BadgeId, machineId: MachineId, options?: AuthorizeLookupOptions): Promise<EntitlementRecord | null>;
}
export interface VendRepositoryPort {
    insertIfNew(envelope: EventEnvelope<VendCaptured>): Promise<boolean>;
}
