import type { BadgeId, MachineId } from "./ids.js";
export interface VendCaptured {
    machineId: MachineId;
    badgeId: BadgeId;
    quantity: number;
    unitPriceMinor: number;
}
