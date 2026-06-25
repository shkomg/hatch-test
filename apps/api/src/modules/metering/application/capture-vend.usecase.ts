import type { CaptureVend, CaptureVendPort, VendRepositoryPort } from "@hatch/contracts";

export class CaptureVendUseCase implements CaptureVendPort {
  constructor(private readonly vendRepository: VendRepositoryPort) {}

  async capture(command: CaptureVend): Promise<void> {
    await this.vendRepository.insertIfNew(command.envelope);
  }
}