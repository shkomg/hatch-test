import {
  BadgeId,
  CAPTURE_VEND_PORT,
  MachineId,
  OperatorId,
  type CaptureVendPort,
} from "@hatch/contracts";
import { eq } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { Inject, Injectable } from "@nestjs/common";

import { DATABASE_CLIENT } from "../../../../shared/database/database.module.js";
import { machineBindings, schema } from "../../../../shared/database/schema.js";
import { withTenant } from "../../../../shared/database/tenant-context.js";
import { OperatorContextService } from "../../../../shared/tenant/operator-context.service.js";
import type { VendorTelemetryDto } from "../inbound/dto/vendor-telemetry.dto.js";

type DatabaseClient = NodePgDatabase<typeof schema>;

@Injectable()
export class VendorTelemetryAdapter {
  constructor(
    @Inject(DATABASE_CLIENT) private readonly db: DatabaseClient,
    @Inject(CAPTURE_VEND_PORT) private readonly captureVend: CaptureVendPort,
    @Inject(OperatorContextService)
    private readonly operatorContextService: OperatorContextService,
  ) {}

  async ingest(raw: VendorTelemetryDto): Promise<"ACCEPTED" | "UNKNOWN_MACHINE"> {
    return withTenant(this.db, this.operatorContextService.getOperatorId(), async (tx) => {
      const [binding] = await tx
        .select({
          operatorId: machineBindings.operatorId,
          machineId: machineBindings.machineId,
        })
        .from(machineBindings)
        .where(eq(machineBindings.vendorMachineCode, raw.mdb_machine))
        .limit(1);

      if (!binding) {
        return "UNKNOWN_MACHINE";
      }

      await this.captureVend.capture({
        envelope: {
          tenantId: OperatorId(binding.operatorId),
          idempotencyKey: raw.vend_token,
          schemaVersion: 1,
          occurredAt: new Date().toISOString(),
          payload: {
            machineId: MachineId(binding.machineId),
            badgeId: BadgeId(raw.badge_ref),
            quantity: raw.dex_qty,
            unitPriceMinor: raw.vendor_price_cents,
          },
        },
      });

      return "ACCEPTED";
    });
  }
}