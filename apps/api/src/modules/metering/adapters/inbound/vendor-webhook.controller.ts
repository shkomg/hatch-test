import {
  BadRequestException,
  Body,
  Controller,
  HttpCode,
  Inject,
  NotFoundException,
  Post,
} from "@nestjs/common";
import {
  INGEST_METERING_TELEMETRY_PORT,
  type IngestMeteringTelemetryPort,
} from "@hatch/contracts";
import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";

import { VendorWebhookDto } from "./dto/vendor-webhook.dto.js";

@Controller("vendor/webhook")
export class VendorWebhookController {
  constructor(
    @Inject(INGEST_METERING_TELEMETRY_PORT)
    private readonly ingestMeteringTelemetry: IngestMeteringTelemetryPort,
  ) {}

  @Post()
  @HttpCode(202)
  async capture(@Body() payload: unknown): Promise<void> {
    const dto = await this.validatePayload(payload);
    const result = await this.ingestMeteringTelemetry.ingest(dto);

    if (result === "INVALID_PAYLOAD") {
      throw new BadRequestException("Invalid vendor webhook payload");
    }

    if (result === "UNKNOWN_MACHINE") {
      throw new NotFoundException("Unknown machine binding");
    }

    if (result === "UNKNOWN_BADGE") {
      throw new NotFoundException("Unknown badge");
    }
  }

  private async validatePayload(payload: unknown): Promise<VendorWebhookDto> {
    const dto = plainToInstance(VendorWebhookDto, payload);
    const errors = await validate(dto, {
      whitelist: true,
      forbidNonWhitelisted: true,
    });

    if (errors.length > 0) {
      throw new BadRequestException("Invalid vendor webhook payload");
    }

    return dto;
  }
}