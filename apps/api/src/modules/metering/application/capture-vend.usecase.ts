import type { CaptureVend, CaptureVendPort, VendRepositoryPort } from "@hatch/contracts";

import type { VendCapturePolicy } from "../domain/vend.js";

export class CaptureVendUseCase implements CaptureVendPort {
  constructor(
    private readonly vendRepository: VendRepositoryPort,
    private readonly vendCapturePolicy: VendCapturePolicy,
  ) {}

  async capture(command: CaptureVend): Promise<void> {
    this.vendCapturePolicy.assertCapturable({
      quantity: command.envelope.payload.quantity,
      unitPriceMinor: command.envelope.payload.unitPriceMinor,
    });

    await this.vendRepository.insertIfNew(command.envelope);
  }
}