import mongoose from "mongoose";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { app } from "../src/app";
import { env } from "../src/config/env";
import { AccessGrantModel } from "../src/models/AccessGrant";
import { AppointmentModel } from "../src/models/Appointment";
import { AuditLogModel } from "../src/models/AuditLog";
import { AvailabilityExceptionModel } from "../src/models/AvailabilityException";
import { AvailabilityRuleModel } from "../src/models/AvailabilityRule";
import { CounterModel } from "../src/models/Counter";
import { DoctorApplicationModel } from "../src/models/DoctorApplication";
import { DoctorModel } from "../src/models/Doctor";
import { FileAssetModel } from "../src/models/FileAsset";
import { PatientModel } from "../src/models/Patient";
import { QrTokenModel } from "../src/models/QrToken";
import { UserModel } from "../src/models/User";
import { hashPassword } from "../src/utils/crypto";
import type { UserRole } from "../src/models/User";
import { loginAccount } from "./helpers/webauthn";

// Dedicated database: the real medvault database is never touched.
const mongoUri = "mongodb://127.0.0.1:27017/medvault-test-flow";
const ORIGIN = env.clientOrigins[0];
const PASSWORD = "TestPass1234";

let databaseAvailable = false;
let sequence = 0;

function unique(prefix: string): string {
  sequence += 1;
  return `${prefix}-${Date.now()}-${sequence}`;
}

function validPdf(): Buffer {
  return Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF\n", "utf8");
}

function validPng(): Buffer {
  return Buffer.from(
    "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000000020001e221bc330000000049454e44ae426082",
    "hex"
  );
}

function futureDate(daysAhead = 7): string {
  const date = new Date();
  date.setDate(date.getDate() + daysAhead);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

async function cleanup(): Promise<void> {
  // Raw collection deletes avoid append-only middleware rejecting test cleanup.
  await Promise.all([
    QrTokenModel.collection.deleteMany({}),
    AppointmentModel.collection.deleteMany({}),
    AvailabilityRuleModel.collection.deleteMany({}),
    AvailabilityExceptionModel.collection.deleteMany({}),
    AccessGrantModel.collection.deleteMany({}),
    AuditLogModel.collection.deleteMany({}),
    PatientModel.collection.deleteMany({}),
    DoctorModel.collection.deleteMany({}),
    DoctorApplicationModel.collection.deleteMany({}),
    FileAssetModel.collection.deleteMany({}),
    UserModel.collection.deleteMany({}),
    CounterModel.collection.deleteMany({})
  ]);
}

async function createUser(
  role: UserRole,
  name: string,
  email = `${unique("user")}@example.test`
) {
  return UserModel.create({
    email,
    passwordHash: await hashPassword(PASSWORD),
    name,
    role,
    status: "active"
  });
}

async function createDoctor(name = "Dr. Fictional Doctor") {
  const user = await createUser("doctor", name);
  const doctor = await DoctorModel.create({
    userId: user._id,
    fullName: name,
    specialization: "General Medicine",
    licenseNumber: unique("LIC")
  });

  return { user, doctor };
}

async function createPatientAccount(name = "Fictional Patient") {
  const user = await createUser("patient", name);
  const patient = await PatientModel.create({
    patientCode: unique("MV-FLOW"),
    fullName: name,
    email: user.email,
    userId: user._id,
    createdBy: user._id,
    allergies: []
  });

  return { user, patient };
}

async function login(
  role: UserRole,
  email: string,
  password = PASSWORD
): Promise<ReturnType<typeof request.agent>> {
  const agent = request.agent(app);
  await loginAccount(agent, { role, email, password });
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
      UserModel.syncIndexes(),
      DoctorModel.syncIndexes(),
      PatientModel.syncIndexes(),
      AppointmentModel.syncIndexes(),
      AvailabilityRuleModel.syncIndexes(),
      AvailabilityExceptionModel.syncIndexes(),
      QrTokenModel.syncIndexes()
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

describe("patient self-registration", () => {
  it("creates a patient role account without starting a session", async (ctx) => {
    if (!databaseAvailable) {
      ctx.skip();
      return;
    }

    const email = `${unique("register")}@example.test`;
    const response = await request(app)
      .post("/api/auth/register/patient")
      .set("Origin", ORIGIN)
      .send({
        fullName: "Fictional Registered Patient",
        email,
        mobile: "9876543210",
        password: PASSWORD,
        confirmPassword: PASSWORD
      });

    expect(response.status).toBe(201);
    expect(response.headers["set-cookie"]).toBeUndefined();
    expect(response.body.user.role).toBe("patient");
    expect(response.body.patient.patientCode).toMatch(/^MV-\d{4}-\d{6}$/);
    expect(response.body.patient.email).toBe(email);

    const storedUser = await UserModel.findOne({ email }).exec();
    const storedPatient = await PatientModel.findOne({
      patientCode: response.body.patient.patientCode
    }).exec();

    expect(storedUser?.role).toBe("patient");
    expect(storedPatient?.userId?.toString()).toBe(storedUser?._id.toString());

    const agent = await login("patient", email);
    const me = await agent.get("/api/auth/me");
    expect(me.status).toBe(200);
    expect(me.body.patient.patientCode).toBe(response.body.patient.patientCode);
  });

  it("rejects duplicate emails and invalid payloads", async (ctx) => {
    if (!databaseAvailable) {
      ctx.skip();
      return;
    }

    const existing = await createUser("patient", "Existing Patient");

    const duplicate = await request(app)
      .post("/api/auth/register/patient")
      .set("Origin", ORIGIN)
      .send({
        fullName: "Duplicate Patient",
        email: existing.email,
        mobile: "9876543210",
        password: PASSWORD,
        confirmPassword: PASSWORD
      });

    expect(duplicate.status).toBe(409);

    const invalid = await request(app)
      .post("/api/auth/register/patient")
      .set("Origin", ORIGIN)
      .send({
        fullName: "X",
        email: "not-an-email",
        mobile: "1",
        password: "short",
        confirmPassword: "different"
      });

    expect(invalid.status).toBe(400);
  });

  it("offers public doctor registration but no public admin registration", async (ctx) => {
    if (!databaseAvailable) {
      ctx.skip();
      return;
    }

    const doctor = await request(app)
      .post("/api/auth/register/doctor")
      .set("Origin", ORIGIN)
      .field("fullName", "Dr. Test Applicant")
      .field("dateOfBirth", "1990-01-01")
      .field("gender", "female")
      .field("email", `applicant-${unique("app")}@example.test`)
      .field("mobile", "9876543210")
      .field("address", "1 Test Street")
      .field("city", "Pune")
      .field("state", "MH")
      .field("pinCode", "411001")
      .field("medicalQualification", "MBBS")
      .field("specialization", "General Medicine")
      .field("yearsOfExperience", "5")
      .field("medicalCouncilName", "Test Medical Council")
      .field("medicalRegistrationNumber", unique("reg"))
      .field("medicalRegistrationYear", "2015")
      .field("hospitalName", "Test Hospital")
      .field("workplaceAddress", "Test Hospital Address")
      .field("declarationAccepted", "true")
      .attach("profilePhoto", validPng(), "photo.png")
      .attach("medicalDegree", validPdf(), "degree.pdf")
      .attach("medicalCouncilRegistration", validPdf(), "council.pdf")
      .attach("governmentId", validPdf(), "id.pdf");

    expect(doctor.status).toBe(201);
    expect(doctor.body.application.applicationRef).toMatch(
      /^MV-APP-\d{4}-\d{6}$/
    );
    expect(doctor.body.application.status).toBe("pending_email_verification");
    expect(doctor.body.tracking.trackingToken).toBeTruthy();

    const admin = await request(app)
      .post("/api/auth/register/admin")
      .set("Origin", ORIGIN)
      .send({});

    expect(admin.status).toBe(404);
  });
});

describe("authentication and role isolation", () => {
  it("rejects server-side role escalation attempts", async (ctx) => {
    if (!databaseAvailable) {
      ctx.skip();
      return;
    }

    const doctor = await createDoctor();
    const patient = await createPatientAccount();
    const admin = await createUser("admin", "Administrator");

    const doctorAgent = await login("doctor", doctor.user.email);
    const patientAgent = await login("patient", patient.user.email);
    const adminAgent = await login("admin", admin.email);

    expect((await patientAgent.get("/api/admin/overview")).status).toBe(403);
    expect((await patientAgent.get("/api/patients")).status).toBe(403);
    expect((await doctorAgent.get("/api/patient/me")).status).toBe(403);
    expect((await doctorAgent.get("/api/admin/overview")).status).toBe(403);
    expect((await adminAgent.get("/api/patient/me")).status).toBe(403);

    const adminOverview = await adminAgent.get("/api/admin/overview");
    expect(adminOverview.status).toBe(200);
    expect(adminOverview.body.stats).toMatchObject({
      doctors: expect.any(Number),
      patients: expect.any(Number)
    });
  });

  it("invalidates the session on logout", async (ctx) => {
    if (!databaseAvailable) {
      ctx.skip();
      return;
    }

    const patient = await createPatientAccount();
    const agent = await login("patient", patient.user.email);

    expect((await agent.get("/api/auth/me")).status).toBe(200);

    const logout = await agent
      .post("/api/auth/logout")
      .set("Origin", ORIGIN);
    expect(logout.status).toBe(200);
    expect((await agent.get("/api/auth/me")).status).toBe(401);
  });

  it("rejects unauthenticated access", async (ctx) => {
    if (!databaseAvailable) {
      ctx.skip();
      return;
    }

    expect((await request(app).get("/api/auth/me")).status).toBe(401);
    expect((await request(app).get("/api/admin/overview")).status).toBe(401);
  });
});

describe("patient self-service", () => {
  it("lets a patient update their profile but not their sign-in email", async (ctx) => {
    if (!databaseAvailable) {
      ctx.skip();
      return;
    }

    const { user, patient } = await createPatientAccount();
    const agent = await login("patient", user.email);

    const response = await agent
      .patch("/api/patient/me")
      .set("Origin", ORIGIN)
      .field("fullName", "Updated Fictional Patient")
      .field("phone", "5551234567")
      .field("email", "attacker@example.test");

    expect(response.status).toBe(200);
    expect(response.body.patient.fullName).toBe("Updated Fictional Patient");
    expect(response.body.patient.email).toBe(patient.email);

    const refreshedUser = await UserModel.findById(user._id).exec();
    expect(refreshedUser?.email).toBe(user.email);
  });

  it("changes a password and invalidates the previous one", async (ctx) => {
    if (!databaseAvailable) {
      ctx.skip();
      return;
    }

    const { user } = await createPatientAccount();
    const agent = await login("patient", user.email);

    const changed = await agent
      .post("/api/patient/me/password")
      .set("Origin", ORIGIN)
      .send({
        currentPassword: PASSWORD,
        newPassword: "NewPass1234",
        confirmPassword: "NewPass1234"
      });

    expect(changed.status).toBe(200);

    const oldLogin = await request(app)
      .post("/api/auth/login")
      .set("Origin", ORIGIN)
      .send({ email: user.email, password: PASSWORD, role: "patient" });
    expect(oldLogin.status).toBe(401);

    const newAgent = await login("patient", user.email, "NewPass1234");
    expect((await newAgent.get("/api/auth/me")).status).toBe(200);
  });
});

describe("patient appointments", () => {
  it("books, prevents double booking, cancels, and rebooks", async (ctx) => {
    if (!databaseAvailable) {
      ctx.skip();
      return;
    }

    const { doctor } = await createDoctor();
    const { user } = await createPatientAccount();
    const agent = await login("patient", user.email);
    const date = futureDate(7);
    const weekday = new Date(`${date}T12:00:00`).getDay();

    await AvailabilityRuleModel.create({
      doctorId: doctor._id,
      weekday,
      startTime: "09:00",
      endTime: "10:00",
      slotMinutes: 30,
      isActive: true
    });

    const directory = await agent.get("/api/patient/doctors");
    expect(directory.status).toBe(200);
    expect(
      directory.body.doctors.map((item: { id: string }) => item.id)
    ).toContain(doctor._id.toString());

    const slots = await agent.get(
      `/api/patient/doctors/${doctor._id.toString()}/slots?date=${date}`
    );
    expect(slots.status).toBe(200);
    expect(slots.body.slots).toEqual([
      { startTime: "09:00", endTime: "09:30" },
      { startTime: "09:30", endTime: "10:00" }
    ]);

    const booked = await agent
      .post("/api/patient/appointments")
      .set("Origin", ORIGIN)
      .send({ doctorId: doctor._id.toString(), date, startTime: "09:00" });

    expect(booked.status).toBe(201);
    expect(booked.body.appointment.status).toBe("booked");

    const duplicate = await agent
      .post("/api/patient/appointments")
      .set("Origin", ORIGIN)
      .send({ doctorId: doctor._id.toString(), date, startTime: "09:00" });

    expect(duplicate.status).toBe(409);

    const cancelled = await agent
      .post(`/api/patient/appointments/${booked.body.appointment.id}/cancel`)
      .set("Origin", ORIGIN);

    expect(cancelled.status).toBe(200);
    expect(cancelled.body.appointment.status).toBe("cancelled");

    const rebooked = await agent
      .post("/api/patient/appointments")
      .set("Origin", ORIGIN)
      .send({ doctorId: doctor._id.toString(), date, startTime: "09:00" });

    expect(rebooked.status).toBe(201);
  });

  it("enforces double-booking prevention at the database level", async (ctx) => {
    if (!databaseAvailable) {
      ctx.skip();
      return;
    }

    const { user, doctor } = await createDoctor();
    const { patient } = await createPatientAccount();
    const date = futureDate(5);

    const first = await AppointmentModel.create({
      doctorId: doctor._id,
      patientId: patient._id,
      date,
      startTime: "11:00",
      endTime: "11:30",
      status: "booked",
      bookedBy: user._id
    });

    await expect(
      AppointmentModel.create({
        doctorId: doctor._id,
        patientId: patient._id,
        date,
        startTime: "11:00",
        endTime: "11:30",
        status: "booked",
        bookedBy: user._id
      })
    ).rejects.toMatchObject({ code: 11000 });

    await AppointmentModel.deleteOne({ _id: first._id }).exec();
  });
});

describe("QR retrieval and rotation policy over HTTP", () => {
  it("allows patient self-retrieval and restricts rotation to creator or admin", async (ctx) => {
    if (!databaseAvailable) {
      ctx.skip();
      return;
    }

    const creator = await createDoctor("Dr. Fictional Creator");
    const other = await createDoctor("Dr. Fictional Other");
    const admin = await createUser("admin", "Administrator");
    const patientUser = await createUser("patient", "Fictional QR Patient");
    const patient = await PatientModel.create({
      patientCode: unique("MV-QR-FLOW"),
      fullName: "Fictional QR Flow Patient",
      userId: patientUser._id,
      createdBy: creator.user._id,
      allergies: []
    });

    const creatorAgent = await login("doctor", creator.user.email);
    const otherAgent = await login("doctor", other.user.email);
    const patientAgent = await login("patient", patientUser.email);
    const adminAgent = await login("admin", admin.email);

    const creatorCard = await creatorAgent.get(
      `/api/patients/${patient._id.toString()}/card`
    );
    expect(creatorCard.status).toBe(200);
    expect(creatorCard.body.qrImage).toMatch(/^data:image\/png;base64,/);

    const otherCard = await otherAgent.get(
      `/api/patients/${patient._id.toString()}/card`
    );
    expect(otherCard.status).toBe(403);

    const selfCard = await patientAgent.get("/api/patient/me/card");
    expect(selfCard.status).toBe(200);
    expect(selfCard.body.qrImage).toMatch(/^data:image\/png;base64,/);

    // Retrieval is idempotent: doctor and patient see the same active token.
    expect(
      await QrTokenModel.countDocuments({
        patientId: patient._id,
        status: "active"
      })
    ).toBe(1);
    expect(selfCard.body.qrImage).toBe(creatorCard.body.qrImage);

    // The card must survive logout and a fresh login.
    const logout = await patientAgent
      .post("/api/auth/logout")
      .set("Origin", ORIGIN);
    expect(logout.status).toBe(200);

    const reLoginPatientAgent = await login("patient", patientUser.email);
    const afterLoginCard = await reLoginPatientAgent.get(
      "/api/patient/me/card"
    );
    expect(afterLoginCard.status).toBe(200);
    expect(afterLoginCard.body.qrImage).toBe(creatorCard.body.qrImage);
    expect(
      await QrTokenModel.countDocuments({
        patientId: patient._id,
        status: "active"
      })
    ).toBe(1);

    const patientRotate = await reLoginPatientAgent
      .post(`/api/patients/${patient._id.toString()}/qr/rotate`)
      .set("Origin", ORIGIN);
    expect(patientRotate.status).toBe(403);

    const adminRotate = await adminAgent
      .post(`/api/admin/qr/${patient._id.toString()}/rotate`)
      .set("Origin", ORIGIN);
    expect(adminRotate.status).toBe(200);
    expect(adminRotate.body.qrImage).toMatch(/^data:image\/png;base64,/);

    // Rotation revokes every previously active token.
    expect(
      await QrTokenModel.countDocuments({
        patientId: patient._id,
        status: "active"
      })
    ).toBe(1);

    const tokenList = await adminAgent.get("/api/admin/qr?status=all");
    expect(tokenList.status).toBe(200);
    expect(tokenList.body.tokens.length).toBeGreaterThan(0);
    for (const token of tokenList.body.tokens as Array<Record<string, unknown>>) {
      expect(token.tokenHash).toBeUndefined();
    }

    const revoke = await adminAgent
      .post(`/api/admin/qr/${patient._id.toString()}/revoke`)
      .set("Origin", ORIGIN);
    expect(revoke.status).toBe(200);
    expect(revoke.body.revoked).toBe(1);

    expect(
      await QrTokenModel.countDocuments({
        patientId: patient._id,
        status: "active"
      })
    ).toBe(0);
  }, 30_000);
});
