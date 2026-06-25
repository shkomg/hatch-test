import { plainToInstance } from "class-transformer";
import { validateSync } from "class-validator";
import { BadRequestException, Injectable, type PipeTransform } from "@nestjs/common";

import { VendorWebhookDto } from "./vendor-webhook.dto.js";

@Injectable()
export class VendorWebhookDtoPipe implements PipeTransform<unknown, VendorWebhookDto> {
  transform(value: unknown): VendorWebhookDto {
    const dto = plainToInstance(VendorWebhookDto, { payload: value });
    const errors = validateSync(dto, {
      whitelist: true,
    });

    if (errors.length > 0) {
      throw new BadRequestException("Invalid vendor webhook payload");
    }

    return dto;
  }
}