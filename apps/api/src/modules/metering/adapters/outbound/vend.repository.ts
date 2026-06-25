import type { EventEnvelope, VendCaptured, VendRepositoryPort } from "@hatch/contracts";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { Inject, Injectable } from "@nestjs/common";

import { DATABASE_CLIENT } from "../../../../shared/database/database.module.js";
import { schema, vends } from "../../../../shared/database/schema.js";
import { withTenant } from "../../../../shared/database/tenant-context.js";

type DatabaseClient = NodePgDatabase<typeof schema>;

@Injectable()
export class VendRepository implements VendRepositoryPort {
  constructor(@Inject(DATABASE_CLIENT) private readonly db: DatabaseClient) {}

  async insertIfNew(envelope: EventEnvelope<VendCaptured>): Promise<boolean> {
    return withTenant(this.db, envelope.tenantId, async (tx) => {
      const rows = await tx
        .insert(vends)
        .values({
          operatorId: envelope.tenantId,
          machineId: envelope.payload.machineId,
          badgeId: envelope.payload.badgeId,
          quantity: envelope.payload.quantity,
          unitPriceMinor: envelope.payload.unitPriceMinor,
          idempotencyKey: envelope.idempotencyKey,
        })
        .onConflictDoNothing({ target: [vends.operatorId, vends.idempotencyKey] })
        .returning({ id: vends.id });

      return rows.length > 0;
    });
  }
}