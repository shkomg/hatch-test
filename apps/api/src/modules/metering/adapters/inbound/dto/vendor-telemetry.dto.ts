import { IsInt, IsString, Min } from "class-validator";

export class VendorTelemetryDto {
  @IsString()
  mdb_machine!: string;

  @IsInt()
  @Min(1)
  dex_qty!: number;

  @IsInt()
  @Min(0)
  vendor_price_cents!: number;

  @IsString()
  vend_token!: string;

  @IsString()
  badge_ref!: string;
}