import { describe, expect, it } from "vitest";

import { BadgeId, MachineId, OperatorId, type VendRepositoryPort } from "@hatch/contracts";

import { CaptureVendUseCase } from "./capture-vend.usecase.js";
import { StructuralVendCapturePolicy } from "../domain/vend-capture-policy.js";

describe("CaptureVendUseCase", () => {
  it("captures a new vend exactly once and treats a redelivery as a no-op", async () => {
    let calls = 0;

    const repository: VendRepositoryPort = {
      insertIfNew: async () => {
        calls += 1;
        return calls === 1;
      },
    };

    const vendCapturePolicy = new StructuralVendCapturePolicy();

    const useCase = new CaptureVendUseCase(repository, vendCapturePolicy);
    const command = {
      envelope: {
        tenantId: OperatorId("operator-1"),
        idempotencyKey: "vend-1",
        schemaVersion: 1,
        occurredAt: new Date().toISOString(),
        payload: {
          machineId: MachineId("machine-1"),
          badgeId: BadgeId("badge-1"),
          quantity: 1,
          unitPriceMinor: 150,
        },
      },
    };

    await expect(useCase.capture(command)).resolves.toBeUndefined();
    await expect(useCase.capture(command)).resolves.toBeUndefined();
    expect(calls).toBe(2);
  });

  it("applies domain invariant checks before persistence", async () => {
    let calls = 0;

    const repository: VendRepositoryPort = {
      insertIfNew: async () => {
        calls += 1;
        return true;
      },
    };

    const useCase = new CaptureVendUseCase(repository, new StructuralVendCapturePolicy());

    await expect(
      useCase.capture({
        envelope: {
          tenantId: OperatorId("operator-1"),
          idempotencyKey: "vend-2",
          schemaVersion: 1,
          occurredAt: new Date().toISOString(),
          payload: {
            machineId: MachineId("machine-1"),
            badgeId: BadgeId("badge-1"),
            quantity: 0,
            unitPriceMinor: 150,
          },
        },
      }),
    ).rejects.toThrow("Vend quantity must be a positive integer");

    expect(calls).toBe(0);
  });
});