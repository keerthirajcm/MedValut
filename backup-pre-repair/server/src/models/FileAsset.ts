import { model, Schema, type Types } from "mongoose";
import { baseSchemaOptions } from "./common";

export const FILE_OWNER_TYPES = [
  "patient_photo",
  "report",
  "prescription"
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
  uploadedBy: Types.ObjectId;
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
    uploadedBy: { type: Schema.Types.ObjectId, ref: "User", required: true }
  },
  baseSchemaOptions
);

export const FileAssetModel = model<FileAssetDocument>(
  "FileAsset",
  fileAssetSchema
);
