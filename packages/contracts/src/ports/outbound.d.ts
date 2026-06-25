import type { EventEnvelope } from "../envelope.js";
import type { VendCaptured } from "../events.js";
import type { BadgeId, MachineId } from "../ids.js";
export interface EntitlementRecord {
    active: boolean;
}
export interface EntitlementRepositoryPort {
    findActive(badgeId: BadgeId, machineId: MachineId): Promise<EntitlementRecord | null>;
}
export interface VendRepositoryPort {
    insertIfNew(envelope: EventEnvelope<VendCaptured>): Promise<boolean>;
}
