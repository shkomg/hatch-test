export interface Vend {
  quantity: number;
  unitPriceMinor: number;
}

export interface VendCapturePolicy {
  assertCapturable(vend: Vend): void;
}