import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { buildApp, API_PREFIX } from "../src/app.js";
import { connect } from "./helpers.js";

const { sql, db } = connect();
let app: FastifyInstance;

beforeAll(async () => {
  app = await buildApp({ db });
  await app.ready();
});

afterAll(async () => {
  await app.close();
  await sql.end({ timeout: 5 });
});

describe("the API surface", () => {
  it("serves health under /api/v1", async () => {
    const res = await app.inject({ method: "GET", url: `${API_PREFIX}/health` });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ status: "ok" });
  });

  it("reports the applied migration count", async () => {
    const res = await app.inject({ method: "GET", url: `${API_PREFIX}/health/db` });
    expect(res.statusCode).toBe(200);
    expect(res.json().migrations).toBeGreaterThan(0);
  });

  it("exposes nothing outside the versioned prefix", async () => {
    const res = await app.inject({ method: "GET", url: "/health" });
    expect(res.statusCode).toBe(404);
  });

  it("returns errors as { error: { code, message } }, never a bare string", async () => {
    const res = await app.inject({ method: "GET", url: `${API_PREFIX}/nope` });
    expect(res.statusCode).toBe(404);
    const body = res.json();
    expect(body.error.code).toBe("NOT_FOUND");
    expect(typeof body.error.message).toBe("string");
  });
});
