import { model, Schema, type Types } from "mongoose";
import { addAppendOnlyGuards } from "./appendOnly";
import { baseSchemaOptions } from "./common";

export interface Medicine {
  name: string;
  dosage: string;
  frequency: string;
  duration: string;
  instructions?: string;
}

export interface PrescriptionDocument {
  _id: Types.ObjectId;
  patientId: Types.ObjectId;
  doctorId: Types.ObjectId;
  recordId?: Types.ObjectId;
  type: "manual" | "upload";
  medicines: Medicine[];
  notes?: string;
  fileId?: Types.ObjectId;
  issuedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const medicineSchema = new Schema<Medicine>(
  {
    name: { type: String, required: true, trim: true },
    dosage: { type: String, required: true, trim: true },
    frequency: { type: String, required: true, trim: true },
    duration: { type: String, required: true, trim: true },
    instructions: { type: String, trim: true }
  },
  { _id: false }
);

const prescriptionSchema = new Schema<PrescriptionDocument>(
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
    recordId: { type: Schema.Types.ObjectId, ref: "MedicalRecord" },
    type: {
      type: String,
      enum: ["manual", "upload"],
      required: true
    },
    medicines: { type: [medicineSchema], default: [] },
    notes: { type: String, trim: true },
    fileId: { type: Schema.Types.ObjectId, ref: "FileAsset" },
    issuedAt: { type: Date, default: Date.now }
  },
  baseSchemaOptions
);

prescriptionSchema.pre("save", async function () {
  if (!this.isNew) {
    throw new Error("Prescriptions are append-only and cannot be modified.");
  }
});

addAppendOnlyGuards(
  prescriptionSchema,
  "Prescriptions are append-only and cannot be modified."
);

export const PrescriptionModel = model<PrescriptionDocument>(
  "Prescription",
  prescriptionSchema
);
