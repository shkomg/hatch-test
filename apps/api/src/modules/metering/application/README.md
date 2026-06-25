Metering use-case orchestration.

- `CaptureVendUseCase` must apply `VendCapturePolicy` before calling `VendRepositoryPort`.
- Persistence idempotency remains owned by `VendRepositoryPort.insertIfNew` (DB constraint is the authority).
