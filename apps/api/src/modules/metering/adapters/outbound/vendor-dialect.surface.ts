export const VENDOR_DIALECT_KEYS = {
  machineCode: "mdb_machine",
  quantity: "dex_qty",
  unitPriceMinor: "vendor_price_cents",
  idempotencyKey: "vend_token",
  badgeRef: "badge_ref",
} as const;

export interface CanonicalVendorTelemetry {
  machineCode: string;
  quantity: number;
  unitPriceMinor: number;
  idempotencyKey: string;
  badgeRef: string;
}
