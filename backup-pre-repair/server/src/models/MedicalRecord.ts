import { model, Schema, type Types } from "mongoose";
import { baseSchemaOptions } from "./common";

export interface Vitals {
  bloodPressure?: string;
  heartRate?: number;
  temperatureC?: number;
  weightKg?: number;
  heightCm?: number;
  oxygenSaturation?: number;
}

export interface MedicalRecordDocument {
  _id: Types.ObjectId;
  patientId: Types.ObjectId;
  doctorId: Types.ObjectId;
  status: "draft" | "finalized";
  encounterDate: Date;
  chiefComplaint?: string;
  diagnosis: string;
  notes?: string;
  vitals?: Vitals;
  recordHash?: string;
  prevHash?: string;
  chainSequence?: number;
  hashVersion?: number;
  finalizedAt?: Date;
  finalizedBy?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const vitalsSchema = new Schema<Vitals>(
  {
    bloodPressure: { type: String, trim: true },
    heartRate: { type: Number, min: 0 },
    temperatureC: { type: Number, min: 0 },
    weightKg: { type: Number, min: 0 },
    heightCm: { type: Number, min: 0 },
    oxygenSaturation: { type: Number, min: 0, max: 100 }
  },
  { _id: false }
);

const medicalRecordSchema = new Schema<MedicalRecordDocument>(
  {
    patientId: {
      type: Schema.Types.ObjectId,
      ref: "Patient",
      required: true,
      index: true
    },
    doctorId: {
      type: Schema.Types.ObjectId,
      ref: "Doctor",
      required: true,
      index: true
    },
    status: {
      type: String,
      enum: ["draft", "finalized"],
      default: "draft",
      index: true
    },
    encounterDate: { type: Date, required: true },
    chiefComplaint: { type: String, trim: true },
    diagnosis: { type: String, required: true, trim: true },
    notes: { type: String, trim: true },
    vitals: { type: vitalsSchema },
    recordHash: { type: String },
    prevHash: { type: String },
    chainSequence: { type: Number, min: 1 },
    hashVersion: { type: Number, default: 1, min: 1 },
    finalizedAt: { type: Date },
    finalizedBy: { type: Schema.Types.ObjectId, ref: "User" }
  },
  baseSchemaOptions
);

medicalRecordSchema.index({ patientId: 1, status: 1, createdAt: -1 });
medicalRecordSchema.index({ doctorId: 1, status: 1, finalizedAt: -1 });
medicalRecordSchema.index(
  { patientId: 1, chainSequence: 1 },
  {
    unique: true,
    partialFilterExpression: { chainSequence: { $exists: true } }
  }
);

medicalRecordSchema.pre("save", async function () {
  const isFinalizing = Boolean(this.$locals.finalizing);

  if (!this.isNew && this.status === "finalized" && !isFinalizing) {
    throw new Error("Finalized medical records are immutable.");
  }
});

function blockMutation(): void {
  throw new Error("Finalized medical records cannot be updated or deleted.");
}

medicalRecordSchema.pre("findOneAndUpdate", async function () {
  blockMutation();
});
medicalRecordSchema.pre("updateOne", async function () {
  blockMutation();
});
medicalRecordSchema.pre("updateMany", async function () {
  blockMutation();
});
medicalRecordSchema.pre("deleteOne", async function () {
  blockMutation();
});
medicalRecordSchema.pre("deleteMany", async function () {
  blockMutation();
});
medicalRecordSchema.pre("findOneAndDelete", async function () {
  blockMutation();
});
medicalRecordSchema.pre("findOneAndReplace", async function () {
  blockMutation();
});
medicalRecordSchema.pre("replaceOne", async function () {
  blockMutation();
});
medicalRecordSchema.pre("bulkWrite", async function () {
  blockMutation();
});

export const MedicalRecordModel = model<MedicalRecordDocument>(
  "MedicalRecord",
  medicalRecordSchema
);
