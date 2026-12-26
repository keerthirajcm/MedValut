import mongoose from "mongoose";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { app } from "../src/app";
import { env } from "../src/config/env";
import { AppointmentModel } from "../src/models/Appointment";
import { AuditLogModel } from "../src/models/AuditLog";
import { DoctorModel } from "../src/models/Doctor";
import { PatientModel } from "../src/models/Patient";
import { QrTokenModel } from "../src/models/QrToken";
import { UserModel } from "../src/models/User";
import { hashPassword, sha256 } from "../src/utils/crypto";
import { loginAccount } from "./helpers/webauthn";

const mongoUri = "mongodb://127.0.0.1:27017/medvault-test-admin-search";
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
    QrTokenModel.collection.deleteMany({}),
    AppointmentModel.collection.deleteMany({}),
    AuditLogModel.collection.deleteMany({}),
    PatientModel.collection.deleteMany({}),
    DoctorModel.collection.deleteMany({}),
    UserModel.collection.deleteMany({})
  ]);
}

async function createAdmin() {
  return UserModel.create({
    email: `${unique("admin")}@example.test`,
    passwordHash: await hashPassword(PASSWORD),
    name: "Fictional Admin",
    role: "admin",
    status: "active"
  });
}

async function login(
  role: "admin" | "doctor",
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
      QrTokenModel.syncIndexes(),
      AppointmentModel.syncIndexes(),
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

async function seed() {
  const admin = await createAdmin();
  const doctorUser = await UserModel.create({
    email: `${unique("doctor")}@example.test`,
    passwordHash: await hashPassword(PASSWORD),
    name: "Dr. Fictional Search",
    role: "doctor",
    status: "active"
  });
  const doctor = await DoctorModel.create({
    userId: doctorUser._id,
    fullName: "Dr. Gamma Search",
    specialization: "Cardiology",
    licenseNumber: unique("LIC")
  });
  const otherUser = await UserModel.create({
    email: `${unique("doctor")}@example.test`,
    passwordHash: await hashPassword(PASSWORD),
    name: "Dr. Fictional Delta",
    role: "doctor",
    status: "active"
  });
  const otherDoctor = await DoctorModel.create({
    userId: otherUser._id,
    fullName: "Dr. Delta Search",
    specialization: "Dermatology",
    licenseNumber: unique("LIC")
  });

  const alice = await PatientModel.create({
    patientCode: "MV-2026-700001",
    fullName: "Alice Fictional",
    createdBy: doctorUser._id,
    allergies: []
  });
  const bob = await PatientModel.create({
    patientCode: "MV-2026-700002",
    fullName: "Bob Fictional",
    createdBy: doctorUser._id,
    allergies: []
  });

  await QrTokenModel.create([
    {
      patientId: alice._id,
      tokenHash: sha256(unique("alice-token")),
      tokenPrefix: "mvh1_alice01",
      tokenVersion: 0,
      scheme: "random",
      status: "active",
      issuedAt: new Date("2026-01-10T08:30:00.000Z")
    },
    {
      patientId: bob._id,
      tokenHash: sha256(unique("bob-token")),
      tokenPrefix: "mvh1_bob0001",
      tokenVersion: 0,
      scheme: "random",
      status: "revoked",
      issuedAt: new Date("2026-02-10T09:15:00.000Z"),
      revokedAt: new Date("2026-02-12T09:15:00.000Z")
    }
  ]);

  await AppointmentModel.create([
    {
      doctorId: doctor._id,
      patientId: alice._id,
      date: "2026-01-15",
      startTime: "09:00",
      endTime: "09:30",
      status: "booked",
      bookedBy: doctorUser._id
    },
    {
      doctorId: otherDoctor._id,
      patientId: bob._id,
      date: "2026-02-20",
      startTime: "10:00",
      endTime: "10:30",
      status: "completed",
      bookedBy: otherUser._id
    },
    {
      doctorId: otherDoctor._id,
      patientId: alice._id,
      date: "2026-03-05",
      startTime: "11:00",
      endTime: "11:30",
      status: "cancelled",
      bookedBy: otherUser._id
    }
  ]);

  const agent = await login("admin", admin.email);
  const doctorAgent = await login("doctor", doctorUser.email);

  return { agent, doctorAgent, alice, bob, admin };
}

describe("GET /api/admin/qr", () => {
  it("searches by patient name and ID", async (ctx) => {
    if (!databaseAvailable) {
      ctx.skip();
      return;
    }

    const { agent } = await seed();

    const byName = await agent
      .get("/api/admin/qr?search=Alice")
      .set("Origin", ORIGIN);
    expect(byName.status).toBe(200);
    expect(byName.body.tokens).toHaveLength(1);
    expect(byName.body.tokens[0].patient.fullName).toBe("Alice Fictional");
    expect(byName.body.tokens[0].tokenHash).toBeUndefined();

    const byCode = await agent
      .get("/api/admin/qr?search=MV-2026-700002")
      .set("Origin", ORIGIN);
    expect(byCode.status).toBe(200);
    expect(byCode.body.tokens).toHaveLength(1);
    expect(byCode.body.tokens[0].patient.patientCode).toBe("MV-2026-700002");
  });

  it("filters by status, year, date, and sorts by creation time", async (ctx) => {
    if (!databaseAvailable) {
      ctx.skip();
      return;
    }

    const { agent } = await seed();

    const active = await agent
      .get("/api/admin/qr?status=active")
      .set("Origin", ORIGIN);
    expect(active.body.tokens).toHaveLength(1);

    const year2026 = await agent
      .get("/api/admin/qr?year=2026")
      .set("Origin", ORIGIN);
    expect(year2026.body.tokens).toHaveLength(2);

    const year2025 = await agent
      .get("/api/admin/qr?year=2025")
      .set("Origin", ORIGIN);
    expect(year2025.body.tokens).toHaveLength(0);

    const date = await agent
      .get("/api/admin/qr?date=2026-01-10")
      .set("Origin", ORIGIN);
    expect(date.body.tokens).toHaveLength(1);

    const oldest = await agent
      .get("/api/admin/qr?sort=oldest")
      .set("Origin", ORIGIN);
    expect(oldest.body.tokens[0].patient.fullName).toBe("Alice Fictional");

    const newest = await agent
      .get("/api/admin/qr?sort=newest")
      .set("Origin", ORIGIN);
    expect(newest.body.tokens[0].patient.fullName).toBe("Bob Fictional");
  });

  it("separates active, explicitly revoked, and rotation-replaced tokens", async (ctx) => {
    if (!databaseAvailable) {
      ctx.skip();
      return;
    }

    const { agent, alice } = await seed();

    await QrTokenModel.create({
      patientId: alice._id,
      tokenHash: sha256(unique("alice-replaced")),
      tokenPrefix: "mvh1_alicerep",
      tokenVersion: 1,
      scheme: "random",
      status: "revoked",
      issuedAt: new Date("2026-01-20T08:30:00.000Z"),
      rotatedAt: new Date("2026-01-20T08:30:00.000Z"),
      revokedAt: new Date("2026-01-20T08:30:00.000Z")
    });

    const active = await agent
      .get("/api/admin/qr?status=active")
      .set("Origin", ORIGIN);
    const revoked = await agent
      .get("/api/admin/qr?status=revoked")
      .set("Origin", ORIGIN);
    const replaced = await agent
      .get("/api/admin/qr?status=replaced")
      .set("Origin", ORIGIN);

    expect(active.status).toBe(200);
    expect(active.body.tokens).toHaveLength(1);
    expect(active.body.tokens[0].status).toBe("active");

    expect(revoked.body.tokens).toHaveLength(1);
    expect(revoked.body.tokens[0].rotatedAt).toBeNull();

    expect(replaced.body.tokens).toHaveLength(1);
    expect(replaced.body.tokens[0].rotatedAt).not.toBeNull();
  });

  it("rejects unknown sort values and invalid dates", async (ctx) => {
    if (!databaseAvailable) {
      ctx.skip();
      return;
    }

    const { agent } = await seed();

    const badSort = await agent
      .get("/api/admin/qr?sort=issuedAt")
      .set("Origin", ORIGIN);
    expect(badSort.status).toBe(400);

    const badDate = await agent
      .get("/api/admin/qr?date=2026-13-40")
      .set("Origin", ORIGIN);
    expect(badDate.status).toBe(400);
  });

  it("restricts the admin QR listing to admins", async (ctx) => {
    if (!databaseAvailable) {
      ctx.skip();
      return;
    }

    const { doctorAgent } = await seed();
    const response = await doctorAgent
      .get("/api/admin/qr")
      .set("Origin", ORIGIN);

    expect(response.status).toBe(403);
  });
});

describe("GET /api/admin/qr/:id/card", () => {
  it("returns the active card for an admin without rotating it", async (ctx) => {
    if (!databaseAvailable) {
      ctx.skip();
      return;
    }

    const { agent, alice } = await seed();
    const patient = await PatientModel.create({
      patientCode: unique("MV-QR-ADMIN"),
      fullName: "Fictional Admin QR",
      createdBy: alice.createdBy,
      allergies: []
    });

    const first = await agent
      .get(`/api/admin/qr/${patient._id.toString()}/card`)
      .set("Origin", ORIGIN);
    expect(first.status).toBe(200);
    expect(first.body.rotated).toBe(false);
    expect(first.body.patient.patientCode).toBe(patient.patientCode);
    expect(first.body.qrImage).toMatch(/^data:image\/png;base64,/);

    const second = await agent
      .get(`/api/admin/qr/${patient._id.toString()}/card`)
      .set("Origin", ORIGIN);
    expect(second.status).toBe(200);
    expect(second.body.issuedAt).toBe(first.body.issuedAt);

    // Retrieval must not create a second active token for the same patient.
    expect(
      await QrTokenModel.countDocuments({
        patientId: patient._id,
        status: "active"
      })
    ).toBe(1);

    const audit = await AuditLogModel.findOne({
      action: "qr.view",
      patientId: patient._id
    }).exec();
    expect(audit).not.toBeNull();
  });

  it("rejects non-admin roles and unknown patients", async (ctx) => {
    if (!databaseAvailable) {
      ctx.skip();
      return;
    }

    const { agent, doctorAgent, alice } = await seed();

    const doctorView = await doctorAgent
      .get(`/api/admin/qr/${alice._id.toString()}/card`)
      .set("Origin", ORIGIN);
    expect(doctorView.status).toBe(403);

    const missing = await agent
      .get("/api/admin/qr/000000000000000000000000/card")
      .set("Origin", ORIGIN);
    expect(missing.status).toBe(404);
  });
});

describe("GET /api/admin/appointments", () => {
  it("searches by patient name/ID and doctor name", async (ctx) => {
    if (!databaseAvailable) {
      ctx.skip();
      return;
    }

    const { agent } = await seed();

    const byPatientName = await agent
      .get("/api/admin/appointments?search=Alice")
      .set("Origin", ORIGIN);
    expect(byPatientName.status).toBe(200);
    expect(byPatientName.body.appointments).toHaveLength(2);

    const byPatientCode = await agent
      .get("/api/admin/appointments?search=MV-2026-700002")
      .set("Origin", ORIGIN);
    expect(byPatientCode.body.appointments).toHaveLength(1);

    const byDoctor = await agent
      .get("/api/admin/appointments?search=Gamma")
      .set("Origin", ORIGIN);
    expect(byDoctor.body.appointments).toHaveLength(1);
    expect(byDoctor.body.appointments[0].doctorId.fullName).toBe(
      "Dr. Gamma Search"
    );
  });

  it("filters by status, date, month, year, and custom range", async (ctx) => {
    if (!databaseAvailable) {
      ctx.skip();
      return;
    }

    const { agent } = await seed();

    const completed = await agent
      .get("/api/admin/appointments?status=completed")
      .set("Origin", ORIGIN);
    expect(completed.body.appointments).toHaveLength(1);

    const exactDate = await agent
      .get("/api/admin/appointments?date=2026-01-15")
      .set("Origin", ORIGIN);
    expect(exactDate.body.appointments).toHaveLength(1);

    const month = await agent
      .get("/api/admin/appointments?month=2026-03")
      .set("Origin", ORIGIN);
    expect(month.body.appointments).toHaveLength(1);

    const year = await agent
      .get("/api/admin/appointments?year=2026")
      .set("Origin", ORIGIN);
    expect(year.body.appointments).toHaveLength(3);

    const range = await agent
      .get("/api/admin/appointments?dateFrom=2026-02-01&dateTo=2026-02-28")
      .set("Origin", ORIGIN);
    expect(range.body.appointments).toHaveLength(1);
  });

  it("sorts by appointment date ascending or descending", async (ctx) => {
    if (!databaseAvailable) {
      ctx.skip();
      return;
    }

    const { agent } = await seed();

    const newest = await agent
      .get("/api/admin/appointments?sort=newest")
      .set("Origin", ORIGIN);
    expect(newest.body.appointments[0].date).toBe("2026-03-05");

    const oldest = await agent
      .get("/api/admin/appointments?sort=oldest")
      .set("Origin", ORIGIN);
    expect(oldest.body.appointments[0].date).toBe("2026-01-15");
  });

  it("rejects invalid ranges, dates, and sort fields", async (ctx) => {
    if (!databaseAvailable) {
      ctx.skip();
      return;
    }

    const { agent } = await seed();

    const reversed = await agent
      .get("/api/admin/appointments?dateFrom=2026-03-01&dateTo=2026-01-01")
      .set("Origin", ORIGIN);
    expect(reversed.status).toBe(400);

    const badSort = await agent
      .get("/api/admin/appointments?sort=createdAt")
      .set("Origin", ORIGIN);
    expect(badSort.status).toBe(400);

    const badDate = await agent
      .get("/api/admin/appointments?date=01-15-2026")
      .set("Origin", ORIGIN);
    expect(badDate.status).toBe(400);
  });
});
