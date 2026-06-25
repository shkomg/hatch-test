import type { EventEnvelope } from "../envelope.js";
import type { VendCaptured } from "../events.js";
import type { BadgeId, MachineId } from "../ids.js";

export interface AuthorizeLookupOptions {
  timeoutMs: number;
}

export const DEFAULT_AUTHORIZE_LOOKUP_TIMEOUT_MS = 3000;

export interface EntitlementRecord {
  active: boolean;
}

export interface EntitlementRepositoryPort {
  // Returns null when a decision cannot be made (including timeout/dependency failure)
  // so the authorize path can fail closed with DENY.
  findActive(
    badgeId: BadgeId,
    machineId: MachineId,
    options?: AuthorizeLookupOptions,
  ): Promise<EntitlementRecord | null>;
}

export interface VendRepositoryPort {
  insertIfNew(envelope: EventEnvelope<VendCaptured>): Promise<boolean>;
}
