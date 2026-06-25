import { describe, expect, it } from "vitest";

import { BadgeId, MachineId, type EntitlementRepositoryPort } from "@hatch/contracts";

import { AuthorizeAccessUseCase } from "./authorize-access.usecase.js";
import { BinaryEntitlementStrategy } from "../domain/binary-entitlement.strategy.js";

describe("AuthorizeAccessUseCase", () => {
  const command = {
    badgeId: BadgeId("badge-1"),
    machineId: MachineId("machine-1"),
  };
  const strategy = new BinaryEntitlementStrategy();

  it("allows an active entitlement", async () => {
    const repository: EntitlementRepositoryPort = {
      findActive: async () => ({ active: true }),
    };

    await expect(new AuthorizeAccessUseCase(repository, strategy).authorize(command)).resolves.toEqual({
      decision: "ALLOW",
      reason: "ENTITLED",
    });
  });

  it("denies a missing entitlement", async () => {
    const repository: EntitlementRepositoryPort = {
      findActive: async () => null,
    };

    await expect(new AuthorizeAccessUseCase(repository, strategy).authorize(command)).resolves.toEqual({
      decision: "DENY",
      reason: "NOT_ENTITLED",
    });
  });

  it("denies an inactive badge or entitlement record", async () => {
    const repository: EntitlementRepositoryPort = {
      findActive: async () => ({ active: false }),
    };

    await expect(new AuthorizeAccessUseCase(repository, strategy).authorize(command)).resolves.toEqual({
      decision: "DENY",
      reason: "NOT_ENTITLED",
    });
  });

  it("fails closed when the repository throws", async () => {
    const repository: EntitlementRepositoryPort = {
      findActive: async () => {
        throw new Error("db down");
      },
    };

    await expect(new AuthorizeAccessUseCase(repository, strategy).authorize(command)).resolves.toEqual({
      decision: "DENY",
      reason: "FAIL_CLOSED",
    });
  });
});