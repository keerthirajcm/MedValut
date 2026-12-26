import mongoose, { Types } from "mongoose";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { MedicalRecordAddendumModel } from "../src/models/MedicalRecordAddendum";
import { MedicalRecordModel } from "../src/models/MedicalRecord";
import { verifyRecordChain } from "../src/services/chain.service";
import { finalizeRecordAtomically } from "../src/services/finalization.service";

// Tests always use a dedicated database so cleanup can never touch real data.
const mongoUri = "mongodb://127.0.0.1:27017/medvault-test";

let databaseAvailable = false;

async function cleanup(patientId: Types.ObjectId): Promise<void> {
  // Use the raw driver so append-only middleware does not reject test cleanup.
  await MedicalRecordAddendumModel.collection.deleteMany({ patientId });
  await MedicalRecordModel.collection.deleteMany({ patientId });
}

function draftRecord(
  patientId: Types.ObjectId,
  doctorId: Types.ObjectId,
  diagnosis: string
) {
  return MedicalRecordModel.create({
    patientId,
    doctorId,
    status: "draft",
    encounterDate: new Date("2026-12-01T09:30:00.000Z"),
    diagnosis
  });
}

beforeAll(async () => {
  try {
    await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 2_000 });
    await Promise.all([
      MedicalRecordModel.syncIndexes(),
      MedicalRecordAddendumModel.syncIndexes()
    ]);

    if (!mongoose.connection.name.includes("test")) {
      throw new Error("Refusing to run database tests outside a test database.");
    }

    await MedicalRecordAddendumModel.collection.deleteMany({});
    await MedicalRecordModel.collection.deleteMany({});
    databaseAvailable = true;
  } catch {
    databaseAvailable = false;
  }
});

afterAll(async () => {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
});

describe("finalization integrity", () => {
  it("serializes concurrent finalizations into one hash chain", async (ctx) => {
    if (!databaseAvailable) {
      ctx.skip();
      return;
    }

    const patientId = new Types.ObjectId();
    const doctorId = new Types.ObjectId();
    const finalizedBy = new Types.ObjectId();

    const [firstDraft, secondDraft] = await Promise.all([
      draftRecord(patientId, doctorId, "Diagnosis A"),
      draftRecord(patientId, doctorId, "Diagnosis B")
    ]);

    const results = await Promise.all([
      finalizeRecordAtomically(firstDraft, finalizedBy),
      finalizeRecordAtomically(secondDraft, finalizedBy)
    ]);

    expect(
      results
        .map((record) => record.chainSequence)
        .sort((first, second) => (first ?? 0) - (second ?? 0))
    ).toEqual([1, 2]);

    const records = await MedicalRecordModel.find({ patientId })
      .sort({ chainSequence: 1 })
      .exec();

    expect(records.map((record) => record.chainSequence)).toEqual([1, 2]);
    expect(records[0].prevHash).toBeUndefined();
    expect(records[1].prevHash).toBe(records[0].recordHash);
    expect(records.every((record) => record.hashVersion === 2)).toBe(true);

    const verification = await verifyRecordChain(records[1]);
    expect(verification.valid).toBe(true);
    expect(verification.recordChecks).toHaveLength(2);

    await cleanup(patientId);
  });

  it("detects a direct database edit to a finalized record", async (ctx) => {
    if (!databaseAvailable) {
      ctx.skip();
      return;
    }

    const patientId = new Types.ObjectId();
    const doctorId = new Types.ObjectId();

    const draft = await MedicalRecordModel.create({
      patientId,
      doctorId,
      status: "draft",
      encounterDate: new Date("2026-12-01T09:30:00.000Z"),
      diagnosis: "Original diagnosis",
      vitals: {
        bloodPressure: "120/80",
        heartRate: 72,
        temperatureC: 36.8
      }
    });
    const finalized = await finalizeRecordAtomically(
      draft,
      new Types.ObjectId()
    );

    expect((await verifyRecordChain(finalized)).valid).toBe(true);

    await MedicalRecordModel.collection.updateOne(
      { _id: finalized._id },
      { $set: { diagnosis: "Tampered diagnosis" } }
    );

    const verification = await verifyRecordChain(finalized);
    expect(verification.valid).toBe(false);
    expect(verification.recordChecks[0].hashValid).toBe(false);

    await cleanup(patientId);
  });
});

describe("addendum integrity", () => {
  it("rejects two addenda claiming the same chain position", async (ctx) => {
    if (!databaseAvailable) {
      ctx.skip();
      return;
    }

    const recordId = new Types.ObjectId();
    const patientId = new Types.ObjectId();
    const doctorId = new Types.ObjectId();
    const base = {
      recordId,
      patientId,
      doctorId,
      reason: "Clarification",
      content: "Original content",
      recordHash: "a".repeat(64),
      hashVersion: 2
    };

    const results = await Promise.allSettled([
      MedicalRecordAddendumModel.create({ ...base, chainSequence: 1 }),
      MedicalRecordAddendumModel.create({ ...base, chainSequence: 1 })
    ]);

    expect(
      results.filter((result) => result.status === "rejected")
    ).toHaveLength(1);

    await cleanup(patientId);
  });
});

describe("append-only enforcement", () => {
  it("rejects model-level updates and deletes", async (ctx) => {
    if (!databaseAvailable) {
      ctx.skip();
      return;
    }

    const patientId = new Types.ObjectId();
    const doctorId = new Types.ObjectId();
    const record = await draftRecord(patientId, doctorId, "Draft diagnosis");

    await expect(
      MedicalRecordModel.updateOne(
        { _id: record._id },
        { $set: { diagnosis: "Changed" } }
      ).exec()
    ).rejects.toThrow(/cannot be updated or deleted/);

    await expect(
      MedicalRecordModel.deleteOne({ _id: record._id }).exec()
    ).rejects.toThrow(/cannot be updated or deleted/);

    const addendum = await MedicalRecordAddendumModel.create({
      recordId: record._id,
      patientId,
      doctorId,
      reason: "Clarification",
      content: "Original content",
      recordHash: "a".repeat(64)
    });

    await expect(
      MedicalRecordAddendumModel.updateOne(
        { _id: addendum._id },
        { $set: { content: "Changed" } }
      ).exec()
    ).rejects.toThrow(/append-only/);

    await expect(
      MedicalRecordAddendumModel.deleteOne({ _id: addendum._id }).exec()
    ).rejects.toThrow(/append-only/);

    await cleanup(patientId);
  });
});
