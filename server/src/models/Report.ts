import { model, Schema, type Types } from "mongoose";
import { addAppendOnlyGuards } from "./appendOnly";
import { baseSchemaOptions } from "./common";

export const REPORT_CATEGORIES = [
  "X-ray",
  "MRI",
  "CT Scan",
  "Ultrasound",
  "ECG",
  "Blood Test",
  "Other"
] as const;

export type ReportCategory = (typeof REPORT_CATEGORIES)[number];

export interface ReportDocument {
  _id: Types.ObjectId;
  patientId: Types.ObjectId;
  doctorId: Types.ObjectId;
  recordId?: Types.ObjectId;
  category: ReportCategory;
  description: string;
  fileId: Types.ObjectId;
  uploadedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const reportSchema = new Schema<ReportDocument>(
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
    category: { type: String, enum: REPORT_CATEGORIES, required: true },
    description: { type: String, required: true, trim: true },
    fileId: {
      type: Schema.Types.ObjectId,
      ref: "FileAsset",
      required: true
    },
    uploadedAt: { type: Date, default: Date.now }
  },
  baseSchemaOptions
);

reportSchema.index({ patientId: 1, uploadedAt: -1 });

reportSchema.pre("save", async function () {
  if (!this.isNew) {
    throw new Error("Uploaded reports are immutable.");
  }
});

addAppendOnlyGuards(reportSchema, "Uploaded reports are immutable.");

export const ReportModel = model<ReportDocument>("Report", reportSchema);
