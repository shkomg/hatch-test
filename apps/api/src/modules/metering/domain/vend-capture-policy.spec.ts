import { describe, expect, it } from "vitest";

import { StructuralVendCapturePolicy } from "./vend-capture-policy.js";

describe("StructuralVendCapturePolicy", () => {
  const policy = new StructuralVendCapturePolicy();

  it("accepts a positive integer quantity and non-negative integer unit price", () => {
    expect(() =>
      policy.assertCapturable({
        quantity: 1,
        unitPriceMinor: 150,
      }),
    ).not.toThrow();
  });

  it("rejects non-positive or non-integer quantity", () => {
    expect(() =>
      policy.assertCapturable({
        quantity: 0,
        unitPriceMinor: 150,
      }),
    ).toThrow("Vend quantity must be a positive integer");

    expect(() =>
      policy.assertCapturable({
        quantity: 1.5,
        unitPriceMinor: 150,
      }),
    ).toThrow("Vend quantity must be a positive integer");
  });

  it("rejects negative or non-integer unit price", () => {
    expect(() =>
      policy.assertCapturable({
        quantity: 1,
        unitPriceMinor: -1,
      }),
    ).toThrow("Vend unitPriceMinor must be a non-negative integer");

    expect(() =>
      policy.assertCapturable({
        quantity: 1,
        unitPriceMinor: 2.5,
      }),
    ).toThrow("Vend unitPriceMinor must be a non-negative integer");
  });
});