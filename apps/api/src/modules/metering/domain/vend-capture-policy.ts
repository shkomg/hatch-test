import type { Vend, VendCapturePolicy } from "./vend.js";

export class StructuralVendCapturePolicy implements VendCapturePolicy {
  assertCapturable(vend: Vend): void {
    if (!Number.isInteger(vend.quantity) || vend.quantity < 1) {
      throw new Error("Vend quantity must be a positive integer");
    }

    if (!Number.isInteger(vend.unitPriceMinor) || vend.unitPriceMinor < 0) {
      throw new Error("Vend unitPriceMinor must be a non-negative integer");
    }
  }
}
