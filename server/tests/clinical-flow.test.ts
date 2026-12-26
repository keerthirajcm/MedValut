import { promises as fs } from "node:fs";
import mongoose, { Types } from "mongoose";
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
import { DoctorModel } from "../src/models/Doctor";
import { FileAssetModel } from "../src/models/FileAsset";
import {
  MedicalRecordModel
} from "../src/models/MedicalRecord";
import { MedicalRecordAddendumModel } from "../src/models/MedicalRecordAddendum";
import { PatientModel } from "../src/models/Patient";
import { PrescriptionModel } from "../src/models/Prescription";
import { QrTokenModel } from "../src/models/QrToken";
import { ReportModel } from "../src/models/Report";
import { UserModel } from "../src/models/User";
import { resolveStoragePath } from "../src/services/storage.service";
import { createOpaqueToken, hashPassword, sha256 } from "../src/utils/crypto";
import type { UserRole } from "../src/models/User";
import { loginAccount } from "./helpers/webauthn";

// Dedicated database: the real medvault database is never touched.
const mongoUri = "mongodb://127.0.0.1:27017/medvault-test-clinical";
const ORIGIN = env.clientOrigins[0];
const PASSWORD = "TestPass1234";

const PDF_BYTES = Buffer.from(
  "%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<<>>\n%%EOF\n",
  "binary"
);
const PNG_BYTES = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d
]);
const JPEG_BYTES = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a]);

let databaseAvailable = false;
let sequence = 0;

function unique(prefix: string): string {
  sequence += 1;
  return `${prefix}-${Date.now()}-${sequence}`;
}

async function cleanup(): Promise<void> {
  const files = await FileAssetModel.find().select("storageKey").lean().exec();

  await Promise.all(
    files.map(async (file) => {
      try {
        await fs.unlink(resolveStoragePath(file.storageKey));
      } catch {
        // The file may not have been written if validation failed.
      }
    })
  );

  // Raw collection deletes avoid append-only middleware rejecting test cleanup.
  await Promise.all([
    QrTokenModel.collection.deleteMany({}),
    AppointmentModel.collection.deleteMany({}),
    AvailabilityRuleModel.collection.deleteMany({}),
    AvailabilityExceptionModel.collection.deleteMany({}),
    AccessGrantModel.collection.deleteMany({}),
    AuditLogModel.collection.deleteMany({}),
    MedicalRecordAddendumModel.collection.deleteMany({}),
    MedicalRecordModel.collection.deleteMany({}),
    ReportModel.collection.deleteMany({}),
    PrescriptionModel.collection.deleteMany({}),
    FileAssetModel.collection.deleteMany({}),
    PatientModel.collection.deleteMany({}),
    DoctorModel.collection.deleteMany({}),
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

async function createPatientOwnedBy(
  owner: { user: { _id: Types.ObjectId } },
  name = "Fictional Patient"
) {
  return PatientModel.create({
    patientCode: unique("MV-CLIN"),
    fullName: name,
    email: `${unique("patient")}@example.test`,
    createdBy: owner.user._id,
    allergies: []
  });
}

async function createPatientAccount(name = "Fictional Patient") {
  const user = await createUser("patient", name);
  const patient = await PatientModel.create({
    patientCode: unique("MV-SELF"),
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

function recordPayload(overrides: Record<string, unknown> = {}) {
  return {
    encounterDate: "2026-02-01T09:30:00.000Z",
    chiefComplaint: "Persistent cough",
    diagnosis: "Acute bronchitis",
    notes: "Fictional clinical note.",
    vitals: {
      bloodPressure: "120/80",
      heartRate: 72,
      temperatureC: 36.8,
      oxygenSaturation: 98
    },
    ...overrides
  };
}

interface FinalizedRecordResponse {
  id: string;
  recordHash: string;
  prevHash?: string;
  chainSequence: number;
  status: string;
}

async function createFinalizedRecord(
  agent: ReturnType<typeof request.agent>,
  patientId: string,
  overrides: Record<string, unknown> = {}
): Promise<FinalizedRecordResponse> {
  const created = await agent
    .post(`/api/patients/${patientId}/records`)
    .set("Origin", ORIGIN)
    .send(recordPayload(overrides));

  expect(created.status).toBe(201);

  const finalized = await agent
    .post(`/api/records/${created.body.record.id}/finalize`)
    .set("Origin", ORIGIN);

  expect(finalized.status).toBe(200);
  return finalized.body.record as FinalizedRecordResponse;
}

async function uploadReport(
  agent: ReturnType<typeof request.agent>,
  patientId: string,
  options: {
    bytes?: Buffer;
    contentType?: string;
    filename?: string;
    category?: string;
  } = {}
) {
  return agent
    .post(`/api/patients/${patientId}/reports`)
    .set("Origin", ORIGIN)
    .field("category", options.category ?? "X-ray")
    .field("description", "Fictional imaging report")
    .attach("file", options.bytes ?? PDF_BYTES, {
      filename: options.filename ?? "report.pdf",
      contentType: options.contentType ?? "application/pdf"
    });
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
      MedicalRecordModel.syncIndexes(),
      MedicalRecordAddendumModel.syncIndexes(),
      ReportModel.syncIndexes(),
      PrescriptionModel.syncIndexes(),
      FileAssetModel.syncIndexes(),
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
  if (databaseAvailable) {
    await cleanup();
  }

  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
});

describe("medical record lifecycle over HTTP", () => {
  it("edits drafts, finalizes immutably, chains records, and adds addenda", async (ctx) => {
    if (!databaseAvailable) {
      ctx.skip();
      return;
    }

    const creator = await createDoctor("Dr. Fictional Author");
    const patient = await createPatientOwnedBy(creator);
    const agent = await login("doctor", creator.user.email);

    const draft = await agent
      .post(`/api/patients/${patient._id.toString()}/records`)
      .set("Origin", ORIGIN)
      .send(recordPayload());

    expect(draft.status).toBe(201);
    expect(draft.body.record.status).toBe("draft");

    const recordId = draft.body.record.id as string;

    const edited = await agent
      .patch(`/api/records/${recordId}`)
      .set("Origin", ORIGIN)
      .send({ diagnosis: "Acute bronchitis, resolved" });
    expect(edited.status).toBe(200);
    expect(edited.body.record.diagnosis).toBe("Acute bronchitis, resolved");

    const finalized = await agent
      .post(`/api/records/${recordId}/finalize`)
      .set("Origin", ORIGIN);

    expect(finalized.status).toBe(200);
    expect(finalized.body.record.status).toBe("finalized");
    expect(finalized.body.record.recordHash).toMatch(/^[a-f0-9]{64}$/);
    expect(finalized.body.record.chainSequence).toBe(1);
    expect(finalized.body.record.finalizedAt).toBeTruthy();
    expect(finalized.body.record.prevHash).toBeUndefined();

    const immutableUpdate = await agent
      .patch(`/api/records/${recordId}`)
      .set("Origin", ORIGIN)
      .send({ diagnosis: "Silent rewrite" });
    expect(immutableUpdate.status).toBe(409);

    const doubleFinalize = await agent
      .post(`/api/records/${recordId}/finalize`)
      .set("Origin", ORIGIN);
    expect(doubleFinalize.status).toBe(409);

    const second = await createFinalizedRecord(
      agent,
      patient._id.toString(),
      { diagnosis: "Follow-up visit" }
    );

    expect(second.prevHash).toBe(finalized.body.record.recordHash);
    expect(second.chainSequence).toBe(2);

    const addendum = await agent
      .post(`/api/records/${recordId}/addenda`)
      .set("Origin", ORIGIN)
      .send({
        reason: "Clarify after review",
        content: "Symptoms resolved after seven days."
      });

    expect(addendum.status).toBe(201);
    expect(addendum.body.addendum.addendumHash).toMatch(/^[a-f0-9]{64}$/);
    expect(addendum.body.addendum.chainSequence).toBe(1);

    const verified = await agent.get(`/api/records/${recordId}/verify`);
    expect(verified.status).toBe(200);
    expect(verified.body.valid).toBe(true);
    expect(verified.body.recordChecks).toHaveLength(1);
    expect(verified.body.addendumChecks).toHaveLength(1);
    expect(verified.body.addendumChecks[0].hashValid).toBe(true);
  }, 30_000);

  it("detects direct database tampering of a finalized record", async (ctx) => {
    if (!databaseAvailable) {
      ctx.skip();
      return;
    }

    const creator = await createDoctor("Dr. Fictional Author");
    const patient = await createPatientOwnedBy(creator);
    const agent = await login("doctor", creator.user.email);
    const record = await createFinalizedRecord(
      agent,
      patient._id.toString()
    );

    expect(
      (await agent.get(`/api/records/${record.id}/verify`)).body
        .valid
    ).toBe(true);

    // Bypass Mongoose guards to simulate direct database tampering.
    await MedicalRecordModel.collection.updateOne(
      { _id: new Types.ObjectId(record.id) },
      { $set: { diagnosis: "Tampered diagnosis" } }
    );

    const verified = await agent.get(
      `/api/records/${record.id}/verify`
    );

    expect(verified.status).toBe(200);
    expect(verified.body.valid).toBe(false);
    expect(verified.body.recordChecks[0].hashValid).toBe(false);
  }, 30_000);

  it("requires authoring access or a live QR grant for records", async (ctx) => {
    if (!databaseAvailable) {
      ctx.skip();
      return;
    }

    const creator = await createDoctor("Dr. Fictional Creator");
    const other = await createDoctor("Dr. Fictional Other");
    const patient = await createPatientOwnedBy(creator);
    const creatorAgent = await login("doctor", creator.user.email);
    const otherAgent = await login("doctor", other.user.email);
    const record = await createFinalizedRecord(
      creatorAgent,
      patient._id.toString()
    );

    expect((await otherAgent.get(`/api/patients/${patient._id}`)).status).toBe(
      403
    );
    expect(
      (await otherAgent.get(
        `/api/patients/${patient._id.toString()}/records`
      )).status
    ).toBe(403);
    expect(
      (await otherAgent.get(`/api/records/${record.id}`)).status
    ).toBe(403);

    const rawToken = createOpaqueToken("mvh1_");
    await QrTokenModel.create({
      patientId: patient._id,
      tokenHash: sha256(rawToken),
      tokenPrefix: rawToken.slice(0, 13),
      status: "active",
      issuedAt: new Date()
    });

    const scan = await otherAgent
      .post("/api/qr/verify")
      .set("Origin", ORIGIN)
      .send({ token: rawToken });

    expect(scan.status).toBe(200);
    expect(scan.body.patient.patientCode).toBe(patient.patientCode);

    expect(
      (await otherAgent.get(`/api/records/${record.id}`)).status
    ).toBe(200);

    const listed = await otherAgent.get(
      `/api/patients/${patient._id.toString()}/records`
    );
    expect(listed.status).toBe(200);
    expect(
      listed.body.records.map((item: { id: string }) => item.id)
    ).toContain(record.id);

    const addendum = await otherAgent
      .post(`/api/records/${record.id}/addenda`)
      .set("Origin", ORIGIN)
      .send({
        reason: "Temporary access addendum",
        content: "Added while holding a live QR grant."
      });
    expect(addendum.status).toBe(201);

    // Expire the grant: authored access remains, temporary access does not.
    await AccessGrantModel.updateMany(
      { doctorId: other.doctor._id, patientId: patient._id },
      { $set: { expiresAt: new Date(Date.now() - 1_000) } }
    );

    expect(
      (await otherAgent.get(`/api/records/${record.id}`)).status
    ).toBe(403);
    expect(
      (await creatorAgent.get(`/api/records/${record.id}`)).status
    ).toBe(200);
  }, 30_000);
});

describe("report upload and private streaming", () => {
  it("accepts validated PDF, PNG, and JPEG uploads", async (ctx) => {
    if (!databaseAvailable) {
      ctx.skip();
      return;
    }

    const creator = await createDoctor("Dr. Fictional Uploader");
    const patient = await createPatientOwnedBy(creator);
    const agent = await login("doctor", creator.user.email);

    const pdf = await uploadReport(agent, patient._id.toString());
    expect(pdf.status).toBe(201);
    expect(pdf.body.report.category).toBe("X-ray");
    expect(pdf.body.report.fileId).toBeTruthy();

    const png = await uploadReport(agent, patient._id.toString(), {
      bytes: PNG_BYTES,
      contentType: "image/png",
      filename: "scan.png",
      category: "Ultrasound"
    });
    expect(png.status).toBe(201);

    const jpeg = await uploadReport(agent, patient._id.toString(), {
      bytes: JPEG_BYTES,
      contentType: "image/jpeg",
      filename: "scan.jpg",
      category: "MRI"
    });
    expect(jpeg.status).toBe(201);

    const listed = await agent.get(
      `/api/patients/${patient._id.toString()}/reports`
    );
    expect(listed.status).toBe(200);
    expect(listed.body.reports).toHaveLength(3);
  }, 30_000);

  it("rejects mismatched magic bytes, unsupported MIME types, oversized files, and invalid categories", async (ctx) => {
    if (!databaseAvailable) {
      ctx.skip();
      return;
    }

    const creator = await createDoctor("Dr. Fictional Uploader");
    const patient = await createPatientOwnedBy(creator);
    const agent = await login("doctor", creator.user.email);
    const patientId = patient._id.toString();

    const wrongMagic = await uploadReport(agent, patientId, {
      bytes: Buffer.from("not really a pdf"),
      contentType: "application/pdf"
    });
    expect(wrongMagic.status).toBe(400);

    const unsupported = await uploadReport(agent, patientId, {
      bytes: Buffer.from("plain text"),
      contentType: "text/plain",
      filename: "note.txt"
    });
    expect(unsupported.status).toBe(400);

    const invalidCategory = await uploadReport(agent, patientId, {
      category: "Not A Category"
    });
    expect(invalidCategory.status).toBe(400);

    const oversizedBytes = Buffer.alloc(
      env.maxUploadMb * 1024 * 1024 + 1
    );
    oversizedBytes.write("%PDF", "ascii");
    const oversized = await uploadReport(agent, patientId, {
      bytes: oversizedBytes
    });
    expect(oversized.status).toBe(413);

    expect(await ReportModel.countDocuments({ patientId })).toBe(0);
  }, 30_000);

  it("streams files privately to the author, patient, QR-granted doctor, and admin only", async (ctx) => {
    if (!databaseAvailable) {
      ctx.skip();
      return;
    }

    const creator = await createDoctor("Dr. Fictional Author");
    const other = await createDoctor("Dr. Fictional Other");
    const patientUser = await createUser("patient", "Fictional Report Owner");
    const patient = await PatientModel.create({
      patientCode: unique("MV-REPORT"),
      fullName: "Fictional Report Owner",
      userId: patientUser._id,
      createdBy: creator.user._id,
      allergies: []
    });
    const outsider = await createPatientAccount("Fictional Outsider");
    const admin = await createUser("admin", "Administrator");

    const creatorAgent = await login("doctor", creator.user.email);
    const otherAgent = await login("doctor", other.user.email);
    const patientAgent = await login("patient", patientUser.email);
    const outsiderAgent = await login("patient", outsider.user.email);
    const adminAgent = await login("admin", admin.email);

    const uploaded = await uploadReport(
      creatorAgent,
      patient._id.toString(),
      { bytes: PDF_BYTES }
    );
    expect(uploaded.status).toBe(201);

    const reportId = uploaded.body.report.id as string;
    const fileId = uploaded.body.report.fileId as string;

    const authorView = await creatorAgent.get(`/api/reports/${reportId}/file`);
    expect(authorView.status).toBe(200);
    expect(authorView.headers["content-type"]).toBe("application/pdf");
    expect(authorView.headers["cache-control"]).toBe("private, no-store");
    expect(authorView.headers["x-content-type-options"]).toBe("nosniff");
    expect(authorView.headers["content-disposition"]).toContain("inline");

    const authorDownload = await creatorAgent.get(
      `/api/reports/${reportId}/file?download=1`
    );
    expect(authorDownload.status).toBe(200);
    expect(authorDownload.headers["content-disposition"]).toContain("attachment");

    const patientView = await patientAgent.get(
      `/api/patient/reports/${reportId}/file`
    );
    expect(patientView.status).toBe(200);

    const outsiderView = await outsiderAgent.get(
      `/api/patient/reports/${reportId}/file`
    );
    expect(outsiderView.status).toBe(404);

    const unauthenticated = await request(app).get(
      `/api/reports/${reportId}/file`
    );
    expect(unauthenticated.status).toBe(401);

    const otherDenied = await otherAgent.get(`/api/reports/${reportId}/file`);
    expect(otherDenied.status).toBe(403);

    await AccessGrantModel.create({
      doctorId: other.doctor._id,
      patientId: patient._id,
      source: "qr_scan",
      expiresAt: new Date(Date.now() + 30 * 60 * 1000)
    });

    const grantedView = await otherAgent.get(`/api/reports/${reportId}/file`);
    expect(grantedView.status).toBe(200);

    const adminView = await adminAgent.get(`/api/files/${fileId}`);
    expect(adminView.status).toBe(200);
    expect(adminView.headers["cache-control"]).toBe("private, no-store");

    const crossPatientFile = await outsiderAgent.get(`/api/files/${fileId}`);
    expect(crossPatientFile.status).toBe(404);

    const audit = await AuditLogModel.countDocuments({
      action: "report.download",
      resourceId: new Types.ObjectId(reportId)
    });
    expect(audit).toBeGreaterThanOrEqual(1);
  }, 30_000);

  it("links a split self-registered account to the clinical record and lists/uploads the doctor's report", async (ctx) => {
    if (!databaseAvailable) {
      ctx.skip();
      return;
    }

    const creator = await createDoctor("Dr. Fictional Split Author");
    const email = `${unique("split")}@example.test`;
    const phone = "9000012345";

    // The clinic record that owns the clinical data (doctor created it first).
    const clinicalPatient = await PatientModel.create({
      patientCode: unique("MV-CLIN"),
      fullName: "Fictional Split Patient",
      email,
      phone,
      createdBy: creator.user._id,
      allergies: []
    });

    const creatorAgent = await login("doctor", creator.user.email);
    const uploaded = await uploadReport(
      creatorAgent,
      clinicalPatient._id.toString(),
      { category: "Blood Test" }
    );
    expect(uploaded.status).toBe(201);
    const reportId = uploaded.body.report.id as string;

    // Simulate the historical bug: a self-registered account linked to a
    // separate, empty Patient row created later.
    const patientUser = await createUser(
      "patient",
      "Fictional Split Patient",
      email
    );
    const duplicatePatient = await PatientModel.create({
      patientCode: unique("MV-SELF"),
      fullName: "Fictional Split Patient",
      email,
      phone,
      userId: patientUser._id,
      createdBy: patientUser._id,
      allergies: []
    });

    await AppointmentModel.create({
      doctorId: creator.doctor._id,
      patientId: duplicatePatient._id,
      date: "2026-02-09",
      startTime: "10:00",
      endTime: "10:30",
      status: "booked",
      bookedBy: patientUser._id
    });

    // Patient login must reconcile the identity before the portal lists data.
    const patientAgent = await login("patient", email);

    const list = await patientAgent.get("/api/patient/reports");
    expect(list.status).toBe(200);
    expect(
      list.body.reports.map((item: { id: string }) => item.id)
    ).toContain(reportId);
    expect(list.body.reports).toHaveLength(1);

    const clinicalAfter = await PatientModel.findById(
      clinicalPatient._id
    ).exec();
    expect(clinicalAfter?.userId?.toString()).toBe(patientUser._id.toString());
    expect(clinicalAfter?.patientCode).toBe(clinicalPatient.patientCode);

    expect(await PatientModel.findById(duplicatePatient._id).exec()).toBeNull();

    const movedAppointment = await AppointmentModel.findOne({
      patientId: clinicalPatient._id
    }).exec();
    expect(movedAppointment?.status).toBe("booked");

    const reconciledAudit = await AuditLogModel.countDocuments({
      action: "patient.identity.reconciled"
    });
    expect(reconciledAudit).toBeGreaterThanOrEqual(1);

    const view = await patientAgent.get(
      `/api/patient/reports/${reportId}/file`
    );
    expect(view.status).toBe(200);
    expect(view.headers["cache-control"]).toBe("private, no-store");
    expect(view.headers["content-disposition"]).toContain("inline");

    const download = await patientAgent.get(
      `/api/patient/reports/${reportId}/file?download=1`
    );
    expect(download.status).toBe(200);
    expect(download.headers["content-disposition"]).toContain("attachment");

    const outsider = await createPatientAccount("Fictional Split Outsider");
    const outsiderAgent = await login("patient", outsider.user.email);
    const outsiderList = await outsiderAgent.get("/api/patient/reports");
    expect(outsiderList.status).toBe(200);
    expect(outsiderList.body.reports).toHaveLength(0);

    const outsiderFile = await outsiderAgent.get(
      `/api/patient/reports/${reportId}/file`
    );
    expect(outsiderFile.status).toBe(404);

    // A doctor must not recreate the same person as a second clinical record.
    const duplicateCreate = await creatorAgent
      .post("/api/patients")
      .set("Origin", ORIGIN)
      .send({
        fullName: "Fictional Split Patient",
        dateOfBirth: "2000-01-01",
        sex: "other",
        bloodGroup: "O+",
        email,
        phone
      });
    expect(duplicateCreate.status).toBe(409);
  }, 30_000);
});

describe("prescription lifecycle", () => {
  it("issues a prescription, lists it for the patient, and isolates other patients", async (ctx) => {
    if (!databaseAvailable) {
      ctx.skip();
      return;
    }

    const creator = await createDoctor("Dr. Fictional Prescriber");
    const patient = await createPatientOwnedBy(creator, "Fictional Rx Patient");
    const patientUser = await createUser(
      "patient",
      "Fictional Rx Patient",
      patient.email
    );
    patient.userId = patientUser._id;
    await patient.save();

    const creatorAgent = await login("doctor", creator.user.email);
    const patientAgent = await login("patient", patientUser.email);
    const outsider = await createPatientAccount("Fictional Rx Outsider");
    const outsiderAgent = await login("patient", outsider.user.email);

    const created = await creatorAgent
      .post(`/api/patients/${patient._id.toString()}/prescriptions`)
      .set("Origin", ORIGIN)
      .send({
        notes: "Fictional prescription for tests",
        medicines: [
          {
            name: "Amoxicillin",
            dosage: "500 mg",
            frequency: "Three times daily",
            duration: "7 days",
            instructions: "Take after food"
          }
        ]
      });

    expect(created.status).toBe(201);
    const prescriptionId = created.body.prescription.id as string;
    expect(prescriptionId).toBeTruthy();

    const doctorList = await creatorAgent
      .get(`/api/patients/${patient._id.toString()}/prescriptions`)
      .set("Origin", ORIGIN);
    expect(doctorList.status).toBe(200);
    expect(doctorList.body.prescriptions).toHaveLength(1);

    const patientList = await patientAgent
      .get("/api/patient/prescriptions")
      .set("Origin", ORIGIN);
    expect(patientList.status).toBe(200);
    expect(
      patientList.body.prescriptions.map((item: { id: string }) => item.id)
    ).toContain(prescriptionId);

    const outsiderList = await outsiderAgent
      .get("/api/patient/prescriptions")
      .set("Origin", ORIGIN);
    expect(outsiderList.status).toBe(200);
    expect(outsiderList.body.prescriptions).toHaveLength(0);

    const otherDoctor = await createDoctor("Dr. Fictional Outsider");
    const otherAgent = await login("doctor", otherDoctor.user.email);
    const denied = await otherAgent
      .post(`/api/patients/${patient._id.toString()}/prescriptions`)
      .set("Origin", ORIGIN)
      .send({
        medicines: [
          {
            name: "Ibuprofen",
            dosage: "200 mg",
            frequency: "Twice daily",
            duration: "3 days"
          }
        ]
      });
    expect(denied.status).toBe(403);
  }, 30_000);
});

describe("administrator oversight", () => {
  it("serves database-derived totals, directories, read-only records, reports, appointments, audit logs, and safe settings", async (ctx) => {
    if (!databaseAvailable) {
      ctx.skip();
      return;
    }

    const creator = await createDoctor("Dr. Fictional Admin Target");
    const patient = await createPatientOwnedBy(creator, "Fictional Admin Patient");
    const patientUser = await createUser("patient", "Fictional Admin Patient");
    patient.userId = patientUser._id;
    await patient.save();

    const admin = await createUser("admin", "Administrator");
    const creatorAgent = await login("doctor", creator.user.email);
    const adminAgent = await login("admin", admin.email);

    const finalized = await createFinalizedRecord(
      creatorAgent,
      patient._id.toString()
    );
    const draftResponse = await creatorAgent
      .post(`/api/patients/${patient._id.toString()}/records`)
      .set("Origin", ORIGIN)
      .send(recordPayload({ diagnosis: "Draft only" }));
    expect(draftResponse.status).toBe(201);

    const report = await uploadReport(creatorAgent, patient._id.toString());
    expect(report.status).toBe(201);

    await AppointmentModel.create({
      doctorId: creator.doctor._id,
      patientId: patient._id,
      date: "2027-01-15",
      startTime: "09:00",
      endTime: "09:30",
      status: "booked",
      bookedBy: patientUser._id
    });

    const overview = await adminAgent.get("/api/admin/overview");
    expect(overview.status).toBe(200);
    expect(overview.body.stats).toMatchObject({
      doctors: 1,
      patients: 1,
      finalizedRecords: 1,
      draftRecords: 1,
      reports: 1,
      upcomingAppointments: expect.any(Number),
      activeQrTokens: expect.any(Number),
      auditEntries: expect.any(Number)
    });

    const doctors = await adminAgent.get(
      `/api/admin/doctors?search=${encodeURIComponent(creator.doctor.licenseNumber)}`
    );
    expect(doctors.status).toBe(200);
    expect(doctors.body.doctors).toHaveLength(1);
    expect(doctors.body.pagination.total).toBe(1);

    const patients = await adminAgent.get(
      `/api/admin/patients?search=${encodeURIComponent(patient.patientCode)}`
    );
    expect(patients.status).toBe(200);
    expect(patients.body.patients).toHaveLength(1);
    expect(patients.body.patients[0].patientCode).toBe(patient.patientCode);

    const records = await adminAgent.get("/api/admin/records?limit=10");
    expect(records.status).toBe(200);
    expect(records.body.records).toHaveLength(1);
    expect(records.body.records[0].id).toBe(finalized.id);

    const detail = await adminAgent.get(
      `/api/admin/records/${finalized.id}`
    );
    expect(detail.status).toBe(200);
    expect(detail.body.record.status).toBe("finalized");
    expect(detail.body.addenda).toEqual([]);
    expect(Array.isArray(detail.body.auditTrail)).toBe(true);

    const draftDetail = await adminAgent.get(
      `/api/admin/records/${draftResponse.body.record.id}`
    );
    expect(draftDetail.status).toBe(404);

    const adminCannotFinalize = await adminAgent
      .post(`/api/records/${finalized.id}/finalize`)
      .set("Origin", ORIGIN);
    expect(adminCannotFinalize.status).toBe(403);

    const reports = await adminAgent.get("/api/admin/reports");
    expect(reports.status).toBe(200);
    expect(reports.body.reports).toHaveLength(1);

    const qr = await adminAgent.get("/api/admin/qr?status=all");
    expect(qr.status).toBe(200);
    for (const token of qr.body.tokens as Array<Record<string, unknown>>) {
      expect(token.tokenHash).toBeUndefined();
      expect(token.tokenPrefix).toBeTruthy();
    }

    const appointments = await adminAgent.get("/api/admin/appointments");
    expect(appointments.status).toBe(200);
    expect(appointments.body.appointments).toHaveLength(1);

    const auditLogs = await adminAgent.get(
      "/api/admin/audit-logs?action=record.finalize"
    );
    expect(auditLogs.status).toBe(200);
    expect(auditLogs.body.entries.length).toBeGreaterThanOrEqual(1);

    const settings = await adminAgent.get("/api/admin/settings");
    expect(settings.status).toBe(200);
    expect(settings.body.settings).toMatchObject({
      qrPolicy: "hybrid",
      qrTokenExpiry: "never",
      secretsExposed: false
    });
    expect(JSON.stringify(settings.body)).not.toContain(env.jwtSecret);
    expect(JSON.stringify(settings.body)).not.toContain(env.qrTokenSecret);
    expect(JSON.stringify(settings.body)).not.toContain("passwordHash");
  }, 30_000);
});
