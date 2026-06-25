import type { Entitlement } from "./entitlement.js";
import type { EntitlementStrategy } from "./entitlement-strategy.js";

export class BinaryEntitlementStrategy implements EntitlementStrategy {
  isEntitled(entitlement: Entitlement | null): boolean {
    return entitlement?.active === true;
  }
}