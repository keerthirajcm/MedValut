import request from "supertest";
import { describe, expect, it } from "vitest";
import { app } from "../src/app";
import { env } from "../src/config/env";

const allowedOrigin = env.clientOrigins[0];

describe("trusted origin enforcement", () => {
  it("rejects a mutation with no Origin header", async () => {
    const response = await request(app)
      .post("/api/does-not-exist")
      .send({ test: true });

    expect(response.status).toBe(403);
  });

  it("rejects a mutation from an untrusted Origin", async () => {
    const response = await request(app)
      .post("/api/does-not-exist")
      .set("Origin", "https://attacker.example")
      .send({ test: true });

    expect(response.status).toBe(403);
  });

  it("allows an allowlisted Origin through to request validation", async () => {
    const response = await request(app)
      .post("/api/auth/login")
      .set("Origin", allowedOrigin)
      .send({});

    expect(response.status).toBe(400);
    expect(response.body.error.message).toBe("Please check the highlighted fields.");
  });

  it("allows safe reads without an Origin header", async () => {
    const response = await request(app).get("/api/health");

    expect(response.status).toBe(200);
  });
});

describe("public health response", () => {
  it("does not disclose environment or database state", async () => {
    const response = await request(app).get("/api/health");

    expect(response.body).toEqual({
      status: "ok",
      service: "medvault-api"
    });
  });
});
