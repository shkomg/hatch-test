import type { EntitlementRepositoryPort } from "@hatch/contracts";
import { and, eq } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { Inject, Injectable } from "@nestjs/common";

import { DATABASE_CLIENT } from "../../../../shared/database/database.module.js";
import { badges, entitlements, schema } from "../../../../shared/database/schema.js";
import { withTenant } from "../../../../shared/database/tenant-context.js";
import { OperatorContextService } from "../../../../shared/tenant/operator-context.service.js";

type DatabaseClient = NodePgDatabase<typeof schema>;

@Injectable()
export class EntitlementRepository implements EntitlementRepositoryPort {
  constructor(
    @Inject(DATABASE_CLIENT) private readonly db: DatabaseClient,
    @Inject(OperatorContextService)
    private readonly operatorContextService: OperatorContextService,
  ) {}

  async findActive(badgeId: string, machineId: string) {
    return withTenant(this.db, this.operatorContextService.getOperatorId(), async (tx) => {
      const [entitlement] = await tx
        .select({ active: entitlements.active })
        .from(entitlements)
        .innerJoin(badges, eq(badges.id, entitlements.badgeId))
        .where(
          and(
            eq(entitlements.badgeId, badgeId),
            eq(entitlements.machineId, machineId),
            eq(entitlements.active, true),
            eq(badges.active, true),
          ),
        )
        .limit(1);

      return entitlement ?? null;
    });
  }
}