import crypto from "node:crypto";
import request from "supertest";
import { afterAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { closePool } from "../src/db/pool.js";

const app = createApp();

describe("Health & Readiness endpoints", () => {
  afterAll(async () => {
    await closePool();
  });

  it("GET /health returns 200 with service status and echoes valid X-Request-Id", async () => {
    const reqId = `health-${crypto.randomUUID()}`;
    const res = await request(app).get("/health").set("x-request-id", reqId);

    expect(res.status).toBe(200);
    expect(res.headers["x-request-id"]).toBe(reqId);
    expect(res.body).toMatchObject({
      status: "ok",
      service: "worksphere-api",
      requestId: reqId,
    });
  });

  it("GET /ready returns 200 when Neon PostgreSQL is reachable", async () => {
    const res = await request(app).get("/ready");

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      status: "ready",
      database: "connected",
    });
  });
});
