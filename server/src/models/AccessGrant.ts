import { model, Schema, type Types } from "mongoose";
import { baseSchemaOptions } from "./common";

export interface AccessGrantDocument {
  _id: Types.ObjectId;
  doctorId: Types.ObjectId;
  patientId: Types.ObjectId;
  source: "qr_scan" | "patient_created" | "treatment";
  expiresAt: Date;
  revokedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const accessGrantSchema = new Schema<AccessGrantDocument>(
  {
    doctorId: {
      type: Schema.Types.ObjectId,
      ref: "Doctor",
      required: true,
      index: true
    },
    patientId: {
      type: Schema.Types.ObjectId,
      ref: "Patient",
      required: true,
      index: true
    },
    source: {
      type: String,
      enum: ["qr_scan", "patient_created", "treatment"],
      required: true
    },
    expiresAt: { type: Date, required: true },
    revokedAt: { type: Date }
  },
  baseSchemaOptions
);

accessGrantSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const AccessGrantModel = model<AccessGrantDocument>(
  "AccessGrant",
  accessGrantSchema
);
