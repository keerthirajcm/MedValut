import { model, Schema, type Types } from "mongoose";
import { baseSchemaOptions } from "./common";

export const FILE_OWNER_TYPES = [
  "patient_photo",
  "report",
  "prescription",
  "doctor_application_document"
] as const;

export type FileOwnerType = (typeof FILE_OWNER_TYPES)[number];

export interface FileAssetDocument {
  _id: Types.ObjectId;
  originalName: string;
  storageKey: string;
  mimeType: string;
  size: number;
  checksum: string;
  ownerType: FileOwnerType;
  patientId?: Types.ObjectId;
  applicationId?: Types.ObjectId;
  uploadedBy?: Types.ObjectId;
  uploadedByRole?: "doctor" | "admin" | "patient" | "applicant";
  createdAt: Date;
  updatedAt: Date;
}

const fileAssetSchema = new Schema<FileAssetDocument>(
  {
    originalName: { type: String, required: true },
    storageKey: { type: String, required: true, unique: true },
    mimeType: { type: String, required: true },
    size: { type: Number, required: true },
    checksum: { type: String, required: true },
    ownerType: { type: String, enum: FILE_OWNER_TYPES, required: true },
    patientId: { type: Schema.Types.ObjectId, ref: "Patient", index: true },
    applicationId: {
      type: Schema.Types.ObjectId,
      ref: "DoctorApplication",
      index: true
    },
    uploadedBy: { type: Schema.Types.ObjectId, ref: "User" },
    uploadedByRole: {
      type: String,
      enum: ["doctor", "admin", "patient", "applicant"]
    }
  },
  baseSchemaOptions
);

export const FileAssetModel = model<FileAssetDocument>(
  "FileAsset",
  fileAssetSchema
);
