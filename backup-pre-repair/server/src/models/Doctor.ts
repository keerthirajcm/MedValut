import { model, Schema, type Types } from "mongoose";
import { baseSchemaOptions } from "./common";

export interface DoctorDocument {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  fullName: string;
  specialization: string;
  licenseNumber: string;
  phone?: string;
  bio?: string;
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
    fullName: { type: String, required: true, trim: true },
    specialization: { type: String, required: true, trim: true },
    licenseNumber: { type: String, required: true, unique: true, trim: true },
    phone: { type: String, trim: true },
    bio: { type: String, trim: true }
  },
  baseSchemaOptions
);

export const DoctorModel = model<DoctorDocument>("Doctor", doctorSchema);
