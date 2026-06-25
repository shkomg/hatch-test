import { Type } from "class-transformer";
import { IsDefined, IsInt, IsNotEmpty, IsOptional, IsString, Min } from "class-validator";

// Explicit ingress seam contract for vendor webhook payload validation.
export class VendorWebhookDto {
  @IsDefined()
  @IsString()
  @IsNotEmpty()
  externalMachineCode!: string;

  @IsDefined()
  @IsString()
  @IsNotEmpty()
  badgeRef!: string;

  @IsDefined()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  quantity!: number;

  @IsDefined()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  unitPriceMinor!: number;

  @IsDefined()
  @IsString()
  @IsNotEmpty()
  idempotencyKey!: string;

  @IsOptional()
  @IsString()
  occurredAt?: string;
}
