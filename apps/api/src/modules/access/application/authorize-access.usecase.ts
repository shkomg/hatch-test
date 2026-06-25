import {
  DEFAULT_AUTHORIZE_LOOKUP_TIMEOUT_MS,
  type AuthorizeAccess,
  type AuthorizeAccessPort,
  type AuthorizeResult,
  type EntitlementRepositoryPort,
} from "@hatch/contracts";

import type { EntitlementStrategy } from "../domain/entitlement-strategy.js";

export class AuthorizeAccessUseCase implements AuthorizeAccessPort {
  constructor(
    private readonly entitlementRepository: EntitlementRepositoryPort,
    private readonly entitlementStrategy: EntitlementStrategy,
  ) {}

  async authorize(command: AuthorizeAccess): Promise<AuthorizeResult> {
    try {
      const entitlement = await this.entitlementRepository.findActive(command.badgeId, command.machineId, {
        timeoutMs: DEFAULT_AUTHORIZE_LOOKUP_TIMEOUT_MS,
      });

      if (entitlement === null) {
        return { decision: "DENY", reason: "FAIL_CLOSED" };
      }

      return this.entitlementStrategy.isEntitled(entitlement)
        ? { decision: "ALLOW", reason: "ENTITLED" }
        : { decision: "DENY", reason: "NOT_ENTITLED" };
    } catch {
      return { decision: "DENY", reason: "FAIL_CLOSED" };
    }
  }
}