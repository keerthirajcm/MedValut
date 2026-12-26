import { model, Schema, type Types } from "mongoose";
import { baseSchemaOptions } from "./common";

export interface DoctorDocument {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  doctorId?: string;
  doctorIdSequence?: number;
  fullName: string;
  specialization: string;
  licenseNumber: string;
  phone?: string;
  bio?: string;
  applicationId?: Types.ObjectId;
  verifiedDocumentIds: Types.ObjectId[];
  approvedAt?: Date;
  approvedBy?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const doctorSchema = new Schema<DoctorDocument>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      unique: true
    },
    doctorId: { type: String, trim: true },
    doctorIdSequence: { type: Number, min: 1 },
    fullName: { type: String, required: true, trim: true },
    specialization: { type: String, required: true, trim: true },
    licenseNumber: { type: String, required: true, unique: true, trim: true },
    phone: { type: String, trim: true },
    bio: { type: String, trim: true },
    applicationId: { type: Schema.Types.ObjectId, ref: "DoctorApplication" },
    verifiedDocumentIds: {
      type: [{ type: Schema.Types.ObjectId, ref: "FileAsset" }],
      default: []
    },
    approvedAt: { type: Date },
    approvedBy: { type: Schema.Types.ObjectId, ref: "User" }
  },
  baseSchemaOptions
);

doctorSchema.index(
  { doctorId: 1 },
  { unique: true, partialFilterExpression: { doctorId: { $type: "string" } } }
);
doctorSchema.index(
  { doctorIdSequence: 1 },
  { unique: true, partialFilterExpression: { doctorIdSequence: { $type: "int" } } }
);
doctorSchema.index(
  { applicationId: 1 },
  { unique: true, partialFilterExpression: { applicationId: { $type: "objectId" } } }
);

export const DoctorModel = model<DoctorDocument>("Doctor", doctorSchema);
