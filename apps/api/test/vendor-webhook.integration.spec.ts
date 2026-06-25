import "reflect-metadata";

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ValidationPipe, type INestApplication } from "@nestjs/common";
import request from "supertest";
import { Test } from "@nestjs/testing";
import { eq } from "drizzle-orm";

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

const hasDatabaseEnv = Boolean(process.env.DATABASE_URL && process.env.APP_DB_URL);
const describeIfDatabase = hasDatabaseEnv ? describe : describe.skip;

describeIfDatabase("Vendor webhook integration", () => {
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
      externalMachineCode: "vendor-machine-1",
      quantity: 1,
      unitPriceMinor: 150,
      idempotencyKey: "vend-token-1",
      badgeRef: badgeId,
    };

    await request(app.getHttpServer()).post("/vendor/webhook").set("x-operator-id", operatorId).send(payload).expect(202);
    await request(app.getHttpServer()).post("/vendor/webhook").set("x-operator-id", operatorId).send(payload).expect(202);

    const rows = await withTenant(db, operatorId, (tx) => tx.select().from(schema.vends));
    expect(rows).toHaveLength(1);
    expect(rows[0]?.idempotencyKey).toBe("vend-token-1");
  });

  it("accepts concurrent duplicate deliveries as a no-op and persists one vend", async () => {
    const operatorId = createOperatorId();
    const { machineId, badgeId } = await seedOperatorGraph(adminDatabaseUrl, operatorId);
    await seedMachineBinding(adminDatabaseUrl, operatorId, machineId, "vendor-machine-concurrent-1");

    const payload = {
      externalMachineCode: "vendor-machine-concurrent-1",
      quantity: 1,
      unitPriceMinor: 150,
      idempotencyKey: "vend-token-concurrent-1",
      badgeRef: badgeId,
    };

    const [first, second] = await Promise.all([
      request(app.getHttpServer()).post("/vendor/webhook").set("x-operator-id", operatorId).send(payload),
      request(app.getHttpServer()).post("/vendor/webhook").set("x-operator-id", operatorId).send(payload),
    ]);

    expect(first.status).toBe(202);
    expect(second.status).toBe(202);

    const rows = await withTenant(db, operatorId, (tx) =>
      tx.select().from(schema.vends).where(eq(schema.vends.idempotencyKey, "vend-token-concurrent-1")),
    );
    expect(rows).toHaveLength(1);
  });

  it("rejects unknown machine bindings", async () => {
    const operatorId = createOperatorId();
    await seedOperatorGraph(adminDatabaseUrl, operatorId);

    await request(app.getHttpServer())
      .post("/vendor/webhook")
      .set("x-operator-id", operatorId)
      .send({
        externalMachineCode: "missing-machine",
        quantity: 1,
        unitPriceMinor: 150,
        idempotencyKey: "vend-token-2",
        badgeRef: createOperatorId(),
      })
      .expect(404);
  });

  it("rejects payloads missing required DTO fields with 400", async () => {
    const operatorId = createOperatorId();

    await request(app.getHttpServer())
      .post("/vendor/webhook")
      .set("x-operator-id", operatorId)
      .send({
        quantity: 1,
        unitPriceMinor: 150,
        idempotencyKey: "vend-token-bad-1",
        badgeRef: createOperatorId(),
      })
      .expect(400);
  });

  it("rejects DTO type and range violations with 400", async () => {
    const operatorId = createOperatorId();

    await request(app.getHttpServer())
      .post("/vendor/webhook")
      .set("x-operator-id", operatorId)
      .send({
        externalMachineCode: "vendor-machine-2",
        quantity: "not-a-number",
        unitPriceMinor: -1,
        idempotencyKey: "vend-token-bad-2",
        badgeRef: createOperatorId(),
      })
      .expect(400);
  });

  it("rejects raw vendor dialect payloads at the DTO seam with 400", async () => {
    const operatorId = createOperatorId();

    await request(app.getHttpServer())
      .post("/vendor/webhook")
      .set("x-operator-id", operatorId)
      .send({
        mdb_machine: "vendor-machine-2",
        dex_qty: 1,
        vendor_price_cents: 150,
        vend_token: "vend-token-bad-3",
        badge_ref: createOperatorId(),
      })
      .expect(400);
  });

  it("rejects missing x-operator-id header with 400", async () => {
    await request(app.getHttpServer())
      .post("/vendor/webhook")
      .send({
        externalMachineCode: "vendor-machine-1",
        quantity: 1,
        unitPriceMinor: 100,
        idempotencyKey: "vend-header-test-1",
        badgeRef: createOperatorId(),
      })
      .expect(400);
  });

  it("rejects malformed (non-UUID) x-operator-id header with 400", async () => {
    await request(app.getHttpServer())
      .post("/vendor/webhook")
      .set("x-operator-id", "not-a-uuid")
      .send({
        externalMachineCode: "vendor-machine-1",
        quantity: 1,
        unitPriceMinor: 100,
        idempotencyKey: "vend-header-test-2",
        badgeRef: createOperatorId(),
      })
      .expect(400);
  });

  it("rejects quantity exceeding maximum with 400", async () => {
    const operatorId = createOperatorId();

    await request(app.getHttpServer())
      .post("/vendor/webhook")
      .set("x-operator-id", operatorId)
      .send({
        externalMachineCode: "vendor-machine-1",
        quantity: 10_000,
        unitPriceMinor: 100,
        idempotencyKey: "vend-max-qty-1",
        badgeRef: createOperatorId(),
      })
      .expect(400);
  });

  it("rejects unitPriceMinor exceeding maximum with 400", async () => {
    const operatorId = createOperatorId();

    await request(app.getHttpServer())
      .post("/vendor/webhook")
      .set("x-operator-id", operatorId)
      .send({
        externalMachineCode: "vendor-machine-1",
        quantity: 1,
        unitPriceMinor: 2_000_000,
        idempotencyKey: "vend-max-price-1",
        badgeRef: createOperatorId(),
      })
      .expect(400);
  });

  it("rejects idempotencyKey exceeding maximum length with 400", async () => {
    const operatorId = createOperatorId();

    await request(app.getHttpServer())
      .post("/vendor/webhook")
      .set("x-operator-id", operatorId)
      .send({
        externalMachineCode: "vendor-machine-1",
        quantity: 1,
        unitPriceMinor: 100,
        idempotencyKey: "a".repeat(256),
        badgeRef: createOperatorId(),
      })
      .expect(400);
  });

  it("rejects badgeRef that is not a UUID with 400", async () => {
    const operatorId = createOperatorId();

    await request(app.getHttpServer())
      .post("/vendor/webhook")
      .set("x-operator-id", operatorId)
      .send({
        externalMachineCode: "vendor-machine-1",
        quantity: 1,
        unitPriceMinor: 100,
        idempotencyKey: "vend-bad-badge-ref-1",
        badgeRef: "not-a-uuid",
      })
      .expect(400);
  });

  it("rejects cross-tenant badge reference with 404", async () => {
    const operatorA = createOperatorId();
    const operatorB = createOperatorId();

    // Operator A owns the badge
    const { badgeId: badgeFromA } = await seedOperatorGraph(adminDatabaseUrl, operatorA);

    // Operator B owns the machine
    const { machineId: machineOfB } = await seedOperatorGraph(adminDatabaseUrl, operatorB);
    await seedMachineBinding(adminDatabaseUrl, operatorB, machineOfB, "vendor-machine-cross-badge");

    // Send webhook as operator B but reference operator A's badge
    await request(app.getHttpServer())
      .post("/vendor/webhook")
      .set("x-operator-id", operatorB)
      .send({
        externalMachineCode: "vendor-machine-cross-badge",
        quantity: 1,
        unitPriceMinor: 100,
        idempotencyKey: "vend-cross-badge-1",
        badgeRef: badgeFromA,
      })
      .expect(404);
  });
});