import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import request from "supertest";

import { AppModule } from "../src/app.module.js";

describe("smoke", () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it("answers liveness without the version header", async () => {
    const response = await request(app.getHttpServer()).get("/health/live");

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: "ok" });
  });

  it("answers readiness without the version header", async () => {
    const response = await request(app.getHttpServer()).get("/health/ready");

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: "ok" });
  });

  it("does not require the version header on operational endpoints", async () => {
    const withoutHeader = await request(app.getHttpServer()).get("/health/live");
    const withHeader = await request(app.getHttpServer())
      .get("/health/live")
      .set("x-api-version", "1");

    expect(withoutHeader.status).toBe(withHeader.status);
  });
});
