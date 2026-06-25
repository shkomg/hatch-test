Pure metering-domain seams.

- `Vend` is the canonical value shape for capture decisions.
- `VendCapturePolicy.assertCapturable(vend)` is the invariant seam the use-case must call before persistence.
- Keep this layer framework-free and vendor-free.
