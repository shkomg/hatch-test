import type { EventEnvelope } from "./envelope.js";
import type { VendCaptured } from "./events.js";
import type { BadgeId, MachineId } from "./ids.js";
export interface AuthorizeAccess {
    machineId: MachineId;
    badgeId: BadgeId;
}
export interface CaptureVend {
    envelope: EventEnvelope<VendCaptured>;
}
