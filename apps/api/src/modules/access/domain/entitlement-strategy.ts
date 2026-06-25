import type { Entitlement } from "./entitlement.js";

export interface EntitlementStrategy {
  isEntitled(entitlement: Entitlement | null): boolean;
}