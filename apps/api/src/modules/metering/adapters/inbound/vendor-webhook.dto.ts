import { IsNotEmptyObject, IsObject } from "class-validator";

export class VendorWebhookDto {
  @IsObject()
  @IsNotEmptyObject()
  payload!: Record<string, unknown>;
}