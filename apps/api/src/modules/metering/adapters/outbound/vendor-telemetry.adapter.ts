import {
  BadgeId,
  CAPTURE_VEND_PORT,
  type IngestMeteringTelemetryPort,
  type MeteringTelemetryIngress,
  type MeteringTelemetryIngressResult,
  MachineId,
  OperatorId,
  type CaptureVendPort,
} from "@hatch/contracts";
import { eq } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { Inject, Injectable } from "@nestjs/common";

import { DATABASE_CLIENT } from "../../../../shared/database/database.module.js";
import { badges, machineBindings, schema } from "../../../../shared/database/schema.js";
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

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isString(value: unknown): value is string {
  return typeof value === "string";
}

function isNonNegativeInt(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

function isPositiveInt(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 1;
}

function fromCanonicalPayload(payload: Record<string, unknown>): MeteringTelemetryIngress | null {
  const externalMachineCode = payload.externalMachineCode;
  const quantity = payload.quantity;
  const unitPriceMinor = payload.unitPriceMinor;
  const idempotencyKey = payload.idempotencyKey;
  const badgeRef = payload.badgeRef;
  const occurredAt = payload.occurredAt;

  if (!isString(externalMachineCode) || !isPositiveInt(quantity) || !isNonNegativeInt(unitPriceMinor)) {
    return null;
  }

  if (!isString(idempotencyKey) || !isString(badgeRef)) {
    return null;
  }

  if (occurredAt !== undefined && !isString(occurredAt)) {
    return null;
  }

  return {
    externalMachineCode,
    quantity,
    unitPriceMinor,
    idempotencyKey,
    badgeRef,
    occurredAt,
  };
}

function toCanonicalVendorTelemetry(payload: unknown): MeteringTelemetryIngress | null {
  if (!isObject(payload)) {
    return null;
  }

  const canonicalPayload = fromCanonicalPayload(payload);
  if (canonicalPayload) {
    return canonicalPayload;
  }

  const machineCode = payload[VENDOR_DIALECT_KEYS.machineCode];
  const quantity = payload[VENDOR_DIALECT_KEYS.quantity];
  const unitPriceMinor = payload[VENDOR_DIALECT_KEYS.unitPriceMinor];
  const idempotencyKey = payload[VENDOR_DIALECT_KEYS.idempotencyKey];
  const badgeRef = payload[VENDOR_DIALECT_KEYS.badgeRef];

  if (!isString(machineCode) || !isPositiveInt(quantity) || !isNonNegativeInt(unitPriceMinor)) {
    return null;
  }

  if (!isString(idempotencyKey) || !isString(badgeRef)) {
    return null;
  }

  return {
    externalMachineCode: machineCode,
    quantity,
    unitPriceMinor,
    idempotencyKey,
    badgeRef,
  };
}

@Injectable()
export class VendorTelemetryAdapter implements IngestMeteringTelemetryPort {
  constructor(
    @Inject(DATABASE_CLIENT) private readonly db: DatabaseClient,
    @Inject(CAPTURE_VEND_PORT) private readonly captureVend: CaptureVendPort,
    @Inject(OperatorContextService)
    private readonly operatorContextService: OperatorContextService,
  ) {}

  async ingest(payload: unknown): Promise<MeteringTelemetryIngressResult> {
    const canonicalPayload = toCanonicalVendorTelemetry(payload);
    if (!canonicalPayload) {
      return "INVALID_PAYLOAD";
    }

    return withTenant(this.db, this.operatorContextService.getOperatorId(), async (tx) => {
      const [binding] = await tx
        .select({
          operatorId: machineBindings.operatorId,
          machineId: machineBindings.machineId,
        })
        .from(machineBindings)
        .where(eq(machineBindings.machineCode, canonicalPayload.externalMachineCode))
        .limit(1);

      if (!binding) {
        return "UNKNOWN_MACHINE";
      }

      // Verify the badge exists and belongs to this operator.
      // The RLS-gated query on `badges` naturally enforces tenant ownership —
      // a badge from a different operator returns zero rows here.
      const [badge] = await tx
        .select({ id: badges.id })
        .from(badges)
        .where(eq(badges.id, canonicalPayload.badgeRef))
        .limit(1);

      if (!badge) {
        return "UNKNOWN_BADGE";
      }

      await this.captureVend.capture({
        envelope: {
          tenantId: OperatorId(binding.operatorId),
          idempotencyKey: canonicalPayload.idempotencyKey,
          schemaVersion: 1,
          occurredAt: canonicalPayload.occurredAt ?? new Date().toISOString(),
          payload: {
            machineId: MachineId(binding.machineId),
            badgeId: BadgeId(canonicalPayload.badgeRef),
            quantity: canonicalPayload.quantity,
            unitPriceMinor: canonicalPayload.unitPriceMinor,
          },
        },
      });

      return "ACCEPTED";
    });
  }
}