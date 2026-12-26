import { model, Schema, type Types } from "mongoose";
import { baseSchemaOptions } from "./common";

export interface MedicalRecordAddendumDocument {
  _id: Types.ObjectId;
  recordId: Types.ObjectId;
  patientId: Types.ObjectId;
  doctorId: Types.ObjectId;
  reason: string;
  content: string;
  recordHash: string;
  addendumHash?: string;
  prevAddendumHash?: string;
  chainSequence?: number;
  hashVersion?: number;
  createdAt: Date;
  updatedAt: Date;
}

const addendumSchema = new Schema<MedicalRecordAddendumDocument>(
  {
    recordId: {
      type: Schema.Types.ObjectId,
      ref: "MedicalRecord",
      required: true,
      index: true
    },
    patientId: {
      type: Schema.Types.ObjectId,
      ref: "Patient",
      required: true,
      index: true
    },
    doctorId: {
      type: Schema.Types.ObjectId,
      ref: "Doctor",
      required: true
    },
    reason: { type: String, required: true, trim: true },
    content: { type: String, required: true, trim: true },
    recordHash: { type: String, required: true },
    addendumHash: { type: String },
    prevAddendumHash: { type: String },
    chainSequence: { type: Number, min: 1 },
    hashVersion: { type: Number, default: 1, min: 1 }
  },
  baseSchemaOptions
);

addendumSchema.index(
  { recordId: 1, chainSequence: 1 },
  {
    unique: true,
    partialFilterExpression: { chainSequence: { $exists: true } }
  }
);

function blockMutation(): void {
  throw new Error("Addenda are append-only and cannot be modified.");
}

addendumSchema.pre("save", async function () {
  if (!this.isNew) {
    blockMutation();
  }
});

addendumSchema.pre("findOneAndUpdate", async function () {
  blockMutation();
});
addendumSchema.pre("updateOne", async function () {
  blockMutation();
});
addendumSchema.pre("updateMany", async function () {
  blockMutation();
});
addendumSchema.pre("findOneAndDelete", async function () {
  blockMutation();
});
addendumSchema.pre("deleteOne", async function () {
  blockMutation();
});
addendumSchema.pre("deleteMany", async function () {
  blockMutation();
});
addendumSchema.pre("findOneAndReplace", async function () {
  blockMutation();
});
addendumSchema.pre("replaceOne", async function () {
  blockMutation();
});
addendumSchema.pre("bulkWrite", async function () {
  blockMutation();
});

export const MedicalRecordAddendumModel =
  model<MedicalRecordAddendumDocument>(
    "MedicalRecordAddendum",
    addendumSchema
  );
