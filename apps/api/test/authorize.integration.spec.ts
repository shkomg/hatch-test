import "reflect-metadata";

import { afterAll, beforeAll, describe, it } from "vitest";
import type { INestApplication } from "@nestjs/common";
import request from "supertest";
import { Test } from "@nestjs/testing";

import { AppModule } from "../src/app.module.js";
import {
  createOperatorId,
  resetAndMigrateDatabase,
  requireAppDatabaseUrl,
  requireDatabaseUrl,
  seedOperatorGraph,
  setBadgeActive,
} from "./setup-db.js";

describe("Authorize endpoint integration", () => {
  let adminDatabaseUrl: string;
  let app: INestApplication;

  beforeAll(async () => {
    adminDatabaseUrl = requireDatabaseUrl();
    const appDatabaseUrl = requireAppDatabaseUrl();

    await resetAndMigrateDatabase(adminDatabaseUrl, appDatabaseUrl);

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
  });

  it("allows active entitlement", async () => {
    const operatorId = createOperatorId();
    const { machineId, badgeId } = await seedOperatorGraph(adminDatabaseUrl, operatorId);

    await request(app.getHttpServer())
      .post("/authorize")
      .set("x-operator-id", operatorId)
      .send({ machineId, badgeId })
      .expect(200)
      .expect({ decision: "ALLOW", reason: "ENTITLED" });
  });

  it("denies inactive badge entitlement", async () => {
    const operatorId = createOperatorId();
    const { machineId, badgeId } = await seedOperatorGraph(adminDatabaseUrl, operatorId);
    await setBadgeActive(adminDatabaseUrl, operatorId, badgeId, false);

    await request(app.getHttpServer())
      .post("/authorize")
      .set("x-operator-id", operatorId)
      .send({ machineId, badgeId })
      .expect(200)
      .expect({ decision: "DENY", reason: "NOT_ENTITLED" });
  });

  it("rejects missing x-operator-id header with 400", async () => {
    await request(app.getHttpServer())
      .post("/authorize")
      .send({ machineId: createOperatorId(), badgeId: createOperatorId() })
      .expect(400);
  });

  it("rejects malformed (non-UUID) x-operator-id header with 400", async () => {
    await request(app.getHttpServer())
      .post("/authorize")
      .set("x-operator-id", "not-a-uuid")
      .send({ machineId: createOperatorId(), badgeId: createOperatorId() })
      .expect(400);
  });
});
