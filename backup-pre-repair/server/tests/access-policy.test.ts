import mongoose, { Types } from "mongoose";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { AccessGrantModel } from "../src/models/AccessGrant";
import { AppointmentModel } from "../src/models/Appointment";
import { DoctorModel } from "../src/models/Doctor";
import { MedicalRecordModel } from "../src/models/MedicalRecord";
import { PatientModel } from "../src/models/Patient";
import { UserModel } from "../src/models/User";
import {
  assertPatientCardAccess,
  hasPatientAccess,
  listAccessiblePatients
} from "../src/services/access.service";

// Use a dedicated database so this file can run alongside the other
// database-backed suite without sharing cleanup state.
const mongoUri = "mongodb://127.0.0.1:27017/medvault-test-access";

let databaseAvailable = false;
let sequence = 0;

function unique(prefix: string): string {
  sequence += 1;
  return `${prefix}-${Date.now()}-${sequence}`;
}

async function cleanup(): Promise<void> {
  // Use the raw driver so append-only middleware does not reject test cleanup.
  await Promise.all([
    MedicalRecordModel.collection.deleteMany({}),
    AppointmentModel.collection.deleteMany({}),
    AccessGrantModel.collection.deleteMany({}),
    PatientModel.collection.deleteMany({}),
    DoctorModel.collection.deleteMany({}),
    UserModel.collection.deleteMany({})
  ]);
}

async function createUser(name: string, role: "doctor" | "admin" = "doctor") {
  return UserModel.create({
    email: `${unique("user")}@example.test`,
    passwordHash: "test-only-placeholder",
    name,
    role,
    status: "active"
  });
}

async function createDoctor(userId: Types.ObjectId, name: string) {
  return DoctorModel.create({
    userId,
    fullName: name,
    specialization: "General Medicine",
    licenseNumber: unique("LIC")
  });
}

async function createPatient(createdBy: Types.ObjectId) {
  return PatientModel.create({
    patientCode: unique("MV-TEST"),
    fullName: "Fictional Test Patient",
    dateOfBirth: new Date("1990-01-01T00:00:00.000Z"),
    sex: "female",
    bloodGroup: "O+",
    createdBy
  });
}

async function grantAccess(
  doctorId: Types.ObjectId,
  patientId: Types.ObjectId,
  expiresAt: Date
) {
  return AccessGrantModel.create({
    doctorId,
    patientId,
    source: "qr_scan",
    expiresAt
  });
}

async function authorRecord(
  doctorId: Types.ObjectId,
  patientId: Types.ObjectId
) {
  return MedicalRecordModel.create({
    doctorId,
    patientId,
    status: "draft",
    encounterDate: new Date("2026-12-01T09:30:00.000Z"),
    diagnosis: "Fictional draft diagnosis"
  });
}

function ids(patients: Array<{ _id: Types.ObjectId }>): string[] {
  return patients.map((patient) => patient._id.toString());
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
      AccessGrantModel.syncIndexes(),
      MedicalRecordModel.syncIndexes()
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

describe("patient access policy", () => {
  it("gives the patient creator permanent access", async (ctx) => {
    if (!databaseAvailable) {
      ctx.skip();
      return;
    }

    const creatorUser = await createUser("Creator Doctor");
    const creator = await createDoctor(
      creatorUser._id,
      "Dr. Fictional Creator"
    );
    const patient = await createPatient(creatorUser._id);

    expect(await hasPatientAccess(creator, patient)).toBe(true);
    expect(ids(await listAccessiblePatients(creator))).toContain(
      patient._id.toString()
    );
  });

  it("honors an active grant and rejects an expired one", async (ctx) => {
    if (!databaseAvailable) {
      ctx.skip();
      return;
    }

    const creatorUser = await createUser("Creator Doctor");
    await createDoctor(creatorUser._id, "Dr. Fictional Creator");

    const otherUser = await createUser("Visiting Doctor");
    const otherDoctor = await createDoctor(
      otherUser._id,
      "Dr. Fictional Visitor"
    );
    const patient = await createPatient(creatorUser._id);

    await grantAccess(
      otherDoctor._id,
      patient._id,
      new Date(Date.now() + 60_000)
    );
    expect(await hasPatientAccess(otherDoctor, patient)).toBe(true);
    expect(ids(await listAccessiblePatients(otherDoctor))).toContain(
      patient._id.toString()
    );

    await AccessGrantModel.updateMany(
      { doctorId: otherDoctor._id, patientId: patient._id },
      { $set: { expiresAt: new Date(Date.now() - 60_000) } }
    );

    expect(await hasPatientAccess(otherDoctor, patient)).toBe(false);
    expect(ids(await listAccessiblePatients(otherDoctor))).not.toContain(
      patient._id.toString()
    );
  });

  it("does not treat an appointment as continuing access", async (ctx) => {
    if (!databaseAvailable) {
      ctx.skip();
      return;
    }

    const creatorUser = await createUser("Creator Doctor");
    await createDoctor(creatorUser._id, "Dr. Fictional Creator");

    const otherUser = await createUser("Appointment Doctor");
    const otherDoctor = await createDoctor(
      otherUser._id,
      "Dr. Fictional Appointment"
    );
    const patient = await createPatient(creatorUser._id);

    await AppointmentModel.create({
      doctorId: otherDoctor._id,
      patientId: patient._id,
      date: "2026-12-10",
      startTime: "09:00",
      endTime: "09:30",
      status: "booked",
      bookedBy: otherUser._id
    });

    expect(await hasPatientAccess(otherDoctor, patient)).toBe(false);
    expect(ids(await listAccessiblePatients(otherDoctor))).not.toContain(
      patient._id.toString()
    );
  });

  it("gives an authoring doctor continuing access", async (ctx) => {
    if (!databaseAvailable) {
      ctx.skip();
      return;
    }

    const creatorUser = await createUser("Creator Doctor");
    await createDoctor(creatorUser._id, "Dr. Fictional Creator");

    const authorUser = await createUser("Author Doctor");
    const author = await createDoctor(authorUser._id, "Dr. Fictional Author");
    const patient = await createPatient(creatorUser._id);

    await authorRecord(author._id, patient._id);

    expect(await hasPatientAccess(author, patient)).toBe(true);
    expect(ids(await listAccessiblePatients(author))).toContain(
      patient._id.toString()
    );
  });
});

describe("QR card policy", () => {
  it("restricts card management to the creator or an admin", async (ctx) => {
    if (!databaseAvailable) {
      ctx.skip();
      return;
    }

    const creatorUser = await createUser("Creator Doctor");
    await createDoctor(creatorUser._id, "Dr. Fictional Creator");

    const otherUser = await createUser("Granted Doctor");
    const otherDoctor = await createDoctor(
      otherUser._id,
      "Dr. Fictional Granted"
    );
    const adminUser = await createUser("Administrator", "admin");
    const patient = await createPatient(creatorUser._id);

    // A current grant gives clinical access but not card management rights.
    await grantAccess(
      otherDoctor._id,
      patient._id,
      new Date(Date.now() + 60_000)
    );

    await expect(
      assertPatientCardAccess(
        { id: creatorUser._id.toString(), role: "doctor" },
        patient._id.toString()
      )
    ).resolves.toMatchObject({ patient: { _id: patient._id } });

    await expect(
      assertPatientCardAccess(
        { id: otherUser._id.toString(), role: "doctor" },
        patient._id.toString()
      )
    ).rejects.toMatchObject({ status: 403 });

    await expect(
      assertPatientCardAccess(
        { id: adminUser._id.toString(), role: "admin" },
        patient._id.toString()
      )
    ).resolves.toMatchObject({ patient: { _id: patient._id } });
  });
});
