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
import { IsInt, IsString, Min } from "class-validator";

import { DATABASE_CLIENT } from "../../../../shared/database/database.module.js";
import { machineBindings, schema } from "../../../../shared/database/schema.js";
import { withTenant } from "../../../../shared/database/tenant-context.js";
import { OperatorContextService } from "../../../../shared/tenant/operator-context.service.js";

type DatabaseClient = NodePgDatabase<typeof schema>;

const VENDOR_DIALECT_KEYS = {
  machineCode: "mdb_machine",
  quantity: "dex_qty",
  unitPriceMinor: "vendor_price_cents",
  idempotencyKey: "vend_token",
  badgeRef: "badge_ref",
} as const;

export class VendorTelemetryDto {
  @IsString()
  [VENDOR_DIALECT_KEYS.machineCode]!: string;

  @IsInt()
  @Min(1)
  [VENDOR_DIALECT_KEYS.quantity]!: number;

  @IsInt()
  @Min(0)
  [VENDOR_DIALECT_KEYS.unitPriceMinor]!: number;

  @IsString()
  [VENDOR_DIALECT_KEYS.idempotencyKey]!: string;

  @IsString()
  [VENDOR_DIALECT_KEYS.badgeRef]!: string;
}

export interface CanonicalVendorTelemetry {
  machineCode: string;
  quantity: number;
  unitPriceMinor: number;
  idempotencyKey: string;
  badgeRef: string;
}

export function toCanonicalVendorTelemetry(dto: VendorTelemetryDto): CanonicalVendorTelemetry {
  return {
    machineCode: dto[VENDOR_DIALECT_KEYS.machineCode],
    quantity: dto[VENDOR_DIALECT_KEYS.quantity],
    unitPriceMinor: dto[VENDOR_DIALECT_KEYS.unitPriceMinor],
    idempotencyKey: dto[VENDOR_DIALECT_KEYS.idempotencyKey],
    badgeRef: dto[VENDOR_DIALECT_KEYS.badgeRef],
  };
}

@Injectable()
export class VendorTelemetryAdapter {
  constructor(
    @Inject(DATABASE_CLIENT) private readonly db: DatabaseClient,
    @Inject(CAPTURE_VEND_PORT) private readonly captureVend: CaptureVendPort,
    @Inject(OperatorContextService)
    private readonly operatorContextService: OperatorContextService,
  ) {}

  async ingest(raw: CanonicalVendorTelemetry): Promise<"ACCEPTED" | "UNKNOWN_MACHINE"> {
    return withTenant(this.db, this.operatorContextService.getOperatorId(), async (tx) => {
      const [binding] = await tx
        .select({
          operatorId: machineBindings.operatorId,
          machineId: machineBindings.machineId,
        })
        .from(machineBindings)
        .where(eq(machineBindings.machineCode, raw.machineCode))
        .limit(1);

      if (!binding) {
        return "UNKNOWN_MACHINE";
      }

      await this.captureVend.capture({
        envelope: {
          tenantId: OperatorId(binding.operatorId),
          idempotencyKey: raw.idempotencyKey,
          schemaVersion: 1,
          occurredAt: new Date().toISOString(),
          payload: {
            machineId: MachineId(binding.machineId),
            badgeId: BadgeId(raw.badgeRef),
            quantity: raw.quantity,
            unitPriceMinor: raw.unitPriceMinor,
          },
        },
      });

      return "ACCEPTED";
    });
  }
}