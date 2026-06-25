import { Type } from "class-transformer";
import { IsDefined, IsInt, IsNotEmpty, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from "class-validator";

// Explicit ingress seam contract for vendor webhook payload validation.
export class VendorWebhookDto {
  @IsDefined()
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  externalMachineCode!: string;

  @IsDefined()
  @IsUUID()
  badgeRef!: string;

  @IsDefined()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(9_999)
  quantity!: number;

  @IsDefined()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(1_000_000)
  unitPriceMinor!: number;

  @IsDefined()
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  idempotencyKey!: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  occurredAt?: string;
}
