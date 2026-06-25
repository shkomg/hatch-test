import { IsInt, IsString, Min } from "class-validator";

import { VENDOR_DIALECT_KEYS } from "../../outbound/vendor-dialect.surface.js";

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