import { describe, expect, it } from "vitest";
import { env } from "../src/config/env";
import {
  adminRecordQuerySchema,
  dateQuerySchema,
  loginSchema,
  patientCreateSchema
} from "../src/validators/schemas";

const validPatient = {
  fullName: "Test Patient",
  dateOfBirth: "1990-04-12",
  sex: "female",
  bloodGroup: "O+"
};

describe("patient validation", () => {
  it("accepts a valid historical date of birth", () => {
    expect(patientCreateSchema.safeParse(validPatient).success).toBe(true);
  });

  it("rejects a future date of birth", () => {
    const result = patientCreateSchema.safeParse({
      ...validPatient,
      dateOfBirth: "2999-01-01"
    });

    expect(result.success).toBe(false);
  });

  it("rejects dates of birth before 1900", () => {
    const result = patientCreateSchema.safeParse({
      ...validPatient,
      dateOfBirth: "1899-12-31"
    });

    expect(result.success).toBe(false);
  });
});

describe("login validation", () => {
  it("rejects passwords longer than bcrypt's 72-byte boundary", () => {
    const result = loginSchema.safeParse({
      email: "doctor@example.test",
      password: "é".repeat(37),
      role: "doctor"
    });

    expect(result.success).toBe(false);
  });

  it("accepts a normal password", () => {
    const result = loginSchema.safeParse({
      email: "doctor@example.test",
      password: "correct horse battery staple",
      role: "doctor"
    });

    expect(result.success).toBe(true);
  });
});

describe("query validation", () => {
  it("coerces and defaults admin pagination", () => {
    expect(adminRecordQuerySchema.parse({})).toEqual({ page: 1, limit: 50 });
    expect(
      adminRecordQuerySchema.parse({ page: "2", limit: "25" })
    ).toEqual({ page: 2, limit: 25 });
  });

  it("rejects an invalid admin page or limit", () => {
    expect(adminRecordQuerySchema.safeParse({ page: "abc" }).success).toBe(
      false
    );
    expect(adminRecordQuerySchema.safeParse({ limit: "101" }).success).toBe(
      false
    );
  });

  it("requires a YYYY-MM-DD date for slot queries", () => {
    expect(dateQuerySchema.safeParse({ date: "2026-12-02" }).success).toBe(
      true
    );
    expect(dateQuerySchema.safeParse({ date: "02/12/2026" }).success).toBe(
      false
    );
  });
});

describe("security configuration", () => {
  it("caps temporary access grants at 30 minutes", () => {
    expect(env.accessGrantMinutes).toBeGreaterThan(0);
    expect(env.accessGrantMinutes).toBeLessThanOrEqual(30);
  });

  it("uses a bare WebAuthn RP ID covered by every expected origin", () => {
    expect(env.webauthnRpId).not.toContain("://");
    expect(env.webauthnRpId).not.toContain(":");

    for (const origin of env.webauthnExpectedOrigins) {
      const host = new URL(origin).hostname;
      expect(
        host === env.webauthnRpId || host.endsWith(`.${env.webauthnRpId}`)
      ).toBe(true);
    }
  });

  it("keeps the QR derivation secret separate from the session secret", () => {
    expect(env.qrTokenSecret).not.toBe(env.jwtSecret);
  });
});
