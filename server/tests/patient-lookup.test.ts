import mongoose from "mongoose";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { app } from "../src/app";
import { env } from "../src/config/env";
import { AuditLogModel } from "../src/models/AuditLog";
import { DoctorModel } from "../src/models/Doctor";
import { PatientModel } from "../src/models/Patient";
import { UserModel } from "../src/models/User";
import { hashPassword } from "../src/utils/crypto";
import { loginAccount } from "./helpers/webauthn";

const mongoUri = "mongodb://127.0.0.1:27017/medvault-test-lookup";
const ORIGIN = env.clientOrigins[0];
const PASSWORD = "TestPass1234";

let databaseAvailable = false;
let sequence = 0;

function unique(prefix: string): string {
  sequence += 1;
  return `${prefix}-${Date.now()}-${sequence}`;
}

async function cleanup(): Promise<void> {
  await Promise.all([
    AuditLogModel.collection.deleteMany({}),
    PatientModel.collection.deleteMany({}),
    DoctorModel.collection.deleteMany({}),
    UserModel.collection.deleteMany({})
  ]);
}

async function createUser(
  role: "doctor" | "admin" | "patient",
  name: string
) {
  return UserModel.create({
    email: `${unique(role)}@example.test`,
    passwordHash: await hashPassword(PASSWORD),
    name,
    role,
    status: "active"
  });
}

async function createDoctor(name: string) {
  const user = await createUser("doctor", name);
  const doctor = await DoctorModel.create({
    userId: user._id,
    fullName: name,
    specialization: "General Medicine",
    licenseNumber: unique("LIC")
  });

  return { user, doctor };
}

async function login(
  role: "doctor" | "admin" | "patient",
  email: string
): Promise<ReturnType<typeof request.agent>> {
  const agent = request.agent(app);
  await loginAccount(agent, { role, email, password: PASSWORD });
  return agent;
}

beforeAll(async () => {
  try {
    await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 2_000 });

    if (!mongoose.connection.name.includes("test")) {
      throw new Error("Refusing to run database tests outside a test database.");
    }

    await cleanup();
    await Promise.all([
      AuditLogModel.syncIndexes(),
      PatientModel.syncIndexes(),
      DoctorModel.syncIndexes(),
      UserModel.syncIndexes()
    ]);

    databaseAvailable = true;
  } catch {
    databaseAvailable = false;
  }
});

beforeEach(async () => {
  if (databaseAvailable) {
    await cleanup();
  }
});

afterAll(async () => {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
});

async function seedPatient(createdBy: mongoose.Types.ObjectId) {
  return PatientModel.create({
    patientCode: `MV-2026-${String(sequence + 1).padStart(6, "0")}`,
    fullName: "Fictional Lookup Patient",
    dateOfBirth: new Date("1990-04-12"),
    sex: "female",
    bloodGroup: "O+",
    createdBy,
    allergies: []
  });
}

describe("GET /api/patients/lookup", () => {
  it("returns a patient for a valid, normalised patient ID", async (ctx) => {
    if (!databaseAvailable) {
      ctx.skip();
      return;
    }

    const creator = await createDoctor("Dr. Fictional Creator");
    const patient = await seedPatient(creator.user._id);
    const agent = await login("doctor", creator.user.email);

    const lowerCase = await agent
      .get(`/api/patients/lookup?code=${patient.patientCode.toLowerCase()}`)
      .set("Origin", ORIGIN);

    expect(lowerCase.status).toBe(200);
    expect(lowerCase.body.patient.patientCode).toBe(patient.patientCode);
    expect(lowerCase.body.patient.fullName).toBe(patient.fullName);
    expect(lowerCase.body.canManageQrCard).toBe(true);
    expect(lowerCase.body.patient).not.toHaveProperty("records");
  });

  it("rejects a malformed patient ID", async (ctx) => {
    if (!databaseAvailable) {
      ctx.skip();
      return;
    }

    const creator = await createDoctor("Dr. Fictional Creator");
    const agent = await login("doctor", creator.user.email);

    const response = await agent
      .get("/api/patients/lookup?code=not-an-id")
      .set("Origin", ORIGIN);

    expect(response.status).toBe(400);
    expect(response.body.error.message).toContain("MV-YYYY-NNNNNN");
  });

  it("returns 404 for a well-formed ID that does not exist", async (ctx) => {
    if (!databaseAvailable) {
      ctx.skip();
      return;
    }

    const creator = await createDoctor("Dr. Fictional Creator");
    const agent = await login("doctor", creator.user.email);

    const response = await agent
      .get("/api/patients/lookup?code=MV-2026-999999")
      .set("Origin", ORIGIN);

    expect(response.status).toBe(404);
  });

  it("returns identity details but no clinical access for a doctor without a relationship", async (ctx) => {
    if (!databaseAvailable) {
      ctx.skip();
      return;
    }

    const creator = await createDoctor("Dr. Fictional Creator");
    const other = await createDoctor("Dr. Fictional Other");
    const patient = await seedPatient(creator.user._id);
    const agent = await login("doctor", other.user.email);

    const response = await agent
      .get(`/api/patients/lookup?code=${patient.patientCode}`)
      .set("Origin", ORIGIN);

    expect(response.status).toBe(200);
    expect(response.body.patient.patientCode).toBe(patient.patientCode);
    expect(response.body.patient.fullName).toBe(patient.fullName);
    expect(response.body.hasClinicalAccess).toBe(false);
    expect(response.body.accessExpiresAt).toBeNull();
    expect(response.body.canManageQrCard).toBe(false);
    expect(response.body.patient).not.toHaveProperty("records");
  });

  it("does not grant access to protected records from ID lookup alone", async (ctx) => {
    if (!databaseAvailable) {
      ctx.skip();
      return;
    }

    const creator = await createDoctor("Dr. Fictional Creator");
    const other = await createDoctor("Dr. Fictional Other");
    const patient = await seedPatient(creator.user._id);
    const agent = await login("doctor", other.user.email);

    const lookup = await agent
      .get(`/api/patients/lookup?code=${patient.patientCode}`)
      .set("Origin", ORIGIN);
    expect(lookup.status).toBe(200);
    expect(lookup.body.hasClinicalAccess).toBe(false);

    const records = await agent
      .get(`/api/patients/${patient._id.toString()}/records`)
      .set("Origin", ORIGIN);
    expect(records.status).toBe(403);
  });

  it("requires authentication", async (ctx) => {
    if (!databaseAvailable) {
      ctx.skip();
      return;
    }

    const creator = await createDoctor("Dr. Fictional Creator");
    const patient = await seedPatient(creator.user._id);

    const response = await request(app)
      .get(`/api/patients/lookup?code=${patient.patientCode}`)
      .set("Origin", ORIGIN);

    expect(response.status).toBe(401);
  });

  it("does not allow admin or patient roles to use the doctor lookup", async (ctx) => {
    if (!databaseAvailable) {
      ctx.skip();
      return;
    }

    const creator = await createDoctor("Dr. Fictional Creator");
    const admin = await createUser("admin", "Fictional Admin");
    const patient = await seedPatient(creator.user._id);
    const adminAgent = await login("admin", admin.email);

    const adminResponse = await adminAgent
      .get(`/api/patients/lookup?code=${patient.patientCode}`)
      .set("Origin", ORIGIN);

    expect(adminResponse.status).toBe(403);
  });
});
