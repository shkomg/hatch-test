import { describe, expect, it } from "vitest";

import {
  AUTHORIZE_ACCESS_PORT,
  BadgeId,
  INGEST_METERING_TELEMETRY_PORT,
  MachineId,
  OperatorId,
  VendId,
} from "../src/index.js";

describe("contracts scaffold", () => {
  it("creates branded identifier factories", () => {
    expect(OperatorId("operator-1")).toBe("operator-1");
    expect(MachineId("machine-1")).toBe("machine-1");
    expect(BadgeId("badge-1")).toBe("badge-1");
    expect(VendId("vend-1")).toBe("vend-1");
  });

  it("exports core tokens", () => {
    expect(AUTHORIZE_ACCESS_PORT).toBeTypeOf("symbol");
    expect(INGEST_METERING_TELEMETRY_PORT).toBeTypeOf("symbol");
  });
});
