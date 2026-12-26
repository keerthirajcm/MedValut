import { model, Schema, type Types } from "mongoose";
import { baseSchemaOptions } from "./common";

export const BLOOD_GROUPS = [
  "A+",
  "A-",
  "B+",
  "B-",
  "AB+",
  "AB-",
  "O+",
  "O-"
] as const;

export type BloodGroup = (typeof BLOOD_GROUPS)[number];

export interface PatientDocument {
  _id: Types.ObjectId;
  patientCode: string;
  fullName: string;
  dateOfBirth?: Date;
  sex?: "male" | "female" | "other";
  bloodGroup?: BloodGroup;
  phone?: string;
  email?: string;
  address?: string;
  emergencyContactName?: string;
  emergencyContactPhone?: string;
  allergies: string[];
  photoFileId?: Types.ObjectId;
  status: "active" | "inactive";
  /**
   * Independent of User.tokenVersion. Rotation/revocation increments this, so
   * a revoked QR token can never be derived and issued again.
   */
  qrTokenVersion: number;
  /**
   * Links a self-registered patient account to its clinical profile. Doctor
   * registration flows leave this unset.
   */
  userId?: Types.ObjectId;
  createdBy: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const patientSchema = new Schema<PatientDocument>(
  {
    patientCode: { type: String, required: true, unique: true, trim: true },
    fullName: { type: String, required: true, trim: true },
    dateOfBirth: { type: Date },
    sex: {
      type: String,
      enum: ["male", "female", "other"]
    },
    bloodGroup: { type: String, enum: BLOOD_GROUPS },
    phone: { type: String, trim: true },
    email: { type: String, lowercase: true, trim: true },
    address: { type: String, trim: true },
    emergencyContactName: { type: String, trim: true },
    emergencyContactPhone: { type: String, trim: true },
    allergies: { type: [String], default: [] },
    photoFileId: { type: Schema.Types.ObjectId, ref: "FileAsset" },
    status: {
      type: String,
      enum: ["active", "inactive"],
      default: "active"
    },
    userId: { type: Schema.Types.ObjectId, ref: "User" },
    qrTokenVersion: { type: Number, default: 0, min: 0 },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", required: true }
  },
  baseSchemaOptions
);

patientSchema.index({ fullName: "text", patientCode: "text" });
patientSchema.index(
  { userId: 1 },
  { unique: true, partialFilterExpression: { userId: { $exists: true } } }
);

export const PatientModel = model<PatientDocument>("Patient", patientSchema);
