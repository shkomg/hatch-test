import type { AuthorizeLookupOptions, EntitlementRepositoryPort } from "@hatch/contracts";
import { and, eq } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { Inject, Injectable } from "@nestjs/common";

import { DATABASE_CLIENT } from "../../../../shared/database/database.module.js";
import { badges, entitlements, schema } from "../../../../shared/database/schema.js";
import { withTenant } from "../../../../shared/database/tenant-context.js";
import { OperatorContextService } from "../../../../shared/tenant/operator-context.service.js";

type DatabaseClient = NodePgDatabase<typeof schema>;

function withTimeout<T>(promise: Promise<T>, timeoutMs?: number): Promise<T> {
  if (!timeoutMs || timeoutMs <= 0) {
    return promise;
  }

  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      const timeoutError = new Error(`Entitlement lookup timed out after ${timeoutMs}ms`);
      timeoutError.name = "TimeoutError";
      reject(timeoutError);
    }, timeoutMs);

    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

@Injectable()
export class EntitlementRepository implements EntitlementRepositoryPort {
  constructor(
    @Inject(DATABASE_CLIENT) private readonly db: DatabaseClient,
    @Inject(OperatorContextService)
    private readonly operatorContextService: OperatorContextService,
  ) {}

  async findActive(badgeId: string, machineId: string, options?: AuthorizeLookupOptions) {
    try {
      return await withTenant(this.db, this.operatorContextService.getOperatorId(), async (tx) => {
        const rows = await withTimeout(
          tx
            .select({
              entitlementActive: entitlements.active,
              badgeActive: badges.active,
            })
            .from(entitlements)
            .innerJoin(badges, eq(badges.id, entitlements.badgeId))
            .where(
              and(eq(entitlements.badgeId, badgeId), eq(entitlements.machineId, machineId)),
            )
            .limit(1),
          options?.timeoutMs,
        );

        const [entitlement] = rows;

        if (!entitlement) {
          return { active: false };
        }

        return {
          active: entitlement.entitlementActive && entitlement.badgeActive,
        };
      });
    } catch {
      return null;
    }
  }
}