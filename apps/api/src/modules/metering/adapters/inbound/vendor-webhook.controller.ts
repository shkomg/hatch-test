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

import { VendorWebhookDtoPipe } from "./vendor-webhook-dto.pipe.js";
import { VendorWebhookDto } from "./vendor-webhook.dto.js";

@Controller("vendor/webhook")
export class VendorWebhookController {
  constructor(
    @Inject(INGEST_METERING_TELEMETRY_PORT)
    private readonly ingestMeteringTelemetry: IngestMeteringTelemetryPort,
  ) {}

  @Post()
  @HttpCode(202)
  async capture(@Body(VendorWebhookDtoPipe) body: VendorWebhookDto): Promise<void> {
    const result = await this.ingestMeteringTelemetry.ingest(body.payload);

    if (result === "INVALID_PAYLOAD") {
      throw new BadRequestException("Invalid vendor webhook payload");
    }

    if (result === "UNKNOWN_MACHINE") {
      throw new NotFoundException("Unknown machine binding");
    }
  }
}