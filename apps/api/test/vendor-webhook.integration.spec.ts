import "reflect-metadata";

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ValidationPipe, type INestApplication } from "@nestjs/common";
import request from "supertest";
import { Test } from "@nestjs/testing";

import { AppModule } from "../src/app.module.js";
import { schema } from "../src/shared/database/schema.js";
import { withTenant } from "../src/shared/database/tenant-context.js";
import {
  createOperatorId,
  createTestDatabase,
  resetAndMigrateDatabase,
  requireAppDatabaseUrl,
  requireDatabaseUrl,
  seedMachineBinding,
  seedOperatorGraph,
} from "./setup-db.js";

describe("Vendor webhook integration", () => {
  let adminDatabaseUrl: string;
  let pool: ReturnType<typeof createTestDatabase>["pool"];
  let db: ReturnType<typeof createTestDatabase>["db"];
  let app: INestApplication;

  beforeAll(async () => {
    adminDatabaseUrl = requireDatabaseUrl();
    const appDatabaseUrl = requireAppDatabaseUrl();
    await resetAndMigrateDatabase(adminDatabaseUrl, appDatabaseUrl);
    ({ pool, db } = createTestDatabase(appDatabaseUrl));

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        transform: true,
      }),
    );
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
    await pool?.end();
  });

  it("accepts duplicate deliveries as a no-op and persists one vend", async () => {
    const operatorId = createOperatorId();
    const { machineId, badgeId } = await seedOperatorGraph(adminDatabaseUrl, operatorId);
    await seedMachineBinding(adminDatabaseUrl, operatorId, machineId, "vendor-machine-1");

    const payload = {
      mdb_machine: "vendor-machine-1",
      dex_qty: 1,
      vendor_price_cents: 150,
      vend_token: "vend-token-1",
      badge_ref: badgeId,
    };

    await request(app.getHttpServer()).post("/vendor/webhook").set("x-operator-id", operatorId).send(payload).expect(202);
    await request(app.getHttpServer()).post("/vendor/webhook").set("x-operator-id", operatorId).send(payload).expect(202);

    const rows = await withTenant(db, operatorId, (tx) => tx.select().from(schema.vends));
    expect(rows).toHaveLength(1);
    expect(rows[0]?.idempotencyKey).toBe("vend-token-1");
  });

  it("treats concurrent duplicate deliveries as a no-op and returns 2xx for both", async () => {
    const operatorId = createOperatorId();
    const { machineId, badgeId } = await seedOperatorGraph(adminDatabaseUrl, operatorId);
    await seedMachineBinding(adminDatabaseUrl, operatorId, machineId, "vendor-machine-concurrent");

    const payload = {
      mdb_machine: "vendor-machine-concurrent",
      dex_qty: 1,
      vendor_price_cents: 275,
      vend_token: "vend-token-concurrent-1",
      badge_ref: badgeId,
    };

    const [first, second] = await Promise.all([
      request(app.getHttpServer()).post("/vendor/webhook").set("x-operator-id", operatorId).send(payload),
      request(app.getHttpServer()).post("/vendor/webhook").set("x-operator-id", operatorId).send(payload),
    ]);

    expect(first.status).toBe(202);
    expect(second.status).toBe(202);

    const rows = await withTenant(db, operatorId, (tx) => tx.select().from(schema.vends));
    expect(rows).toHaveLength(1);
    expect(rows[0]?.idempotencyKey).toBe("vend-token-concurrent-1");
  });

  it("rejects unknown machine bindings", async () => {
    const operatorId = createOperatorId();
    await seedOperatorGraph(adminDatabaseUrl, operatorId);

    await request(app.getHttpServer())
      .post("/vendor/webhook")
      .set("x-operator-id", operatorId)
      .send({
        mdb_machine: "missing-machine",
        dex_qty: 1,
        vendor_price_cents: 150,
        vend_token: "vend-token-2",
        badge_ref: createOperatorId(),
      })
      .expect(404);
  });

  it("rejects malformed payloads with 400", async () => {
    const operatorId = createOperatorId();

    await request(app.getHttpServer())
      .post("/vendor/webhook")
      .set("x-operator-id", operatorId)
      .send({
        mdb_machine: "vendor-machine-2",
        dex_qty: 0,
        vendor_price_cents: -1,
        vend_token: "vend-token-bad",
      })
      .expect(400);
  });
});