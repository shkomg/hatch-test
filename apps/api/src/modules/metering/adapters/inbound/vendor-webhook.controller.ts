import { Body, Controller, HttpCode, Inject, NotFoundException, Post } from "@nestjs/common";

import {
  toCanonicalVendorTelemetry,
  VendorTelemetryAdapter,
  VendorTelemetryDto,
} from "../outbound/vendor-telemetry.adapter.js";

@Controller("vendor/webhook")
export class VendorWebhookController {
  constructor(
    @Inject(VendorTelemetryAdapter)
    private readonly vendorTelemetryAdapter: VendorTelemetryAdapter,
  ) {}

  @Post()
  @HttpCode(202)
  async capture(@Body() dto: VendorTelemetryDto): Promise<void> {
    const result = await this.vendorTelemetryAdapter.ingest(toCanonicalVendorTelemetry(dto));

    if (result === "UNKNOWN_MACHINE") {
      throw new NotFoundException("Unknown machine binding");
    }
  }
}