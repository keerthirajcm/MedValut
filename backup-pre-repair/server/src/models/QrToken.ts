import { model, Schema, type Types } from "mongoose";
import { baseSchemaOptions } from "./common";

export interface QrTokenDocument {
  _id: Types.ObjectId;
  patientId: Types.ObjectId;
  tokenHash: string;
  tokenPrefix: string;
  status: "active" | "revoked";
  issuedAt: Date;
  revokedAt?: Date;
  revokedBy?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const qrTokenSchema = new Schema<QrTokenDocument>(
  {
    patientId: {
      type: Schema.Types.ObjectId,
      ref: "Patient",
      required: true,
      index: true
    },
    tokenHash: { type: String, required: true, unique: true },
    tokenPrefix: { type: String, required: true },
    status: {
      type: String,
      enum: ["active", "revoked"],
      default: "active"
    },
    issuedAt: { type: Date, default: Date.now },
    revokedAt: { type: Date },
    revokedBy: { type: Schema.Types.ObjectId, ref: "User" }
  },
  baseSchemaOptions
);

qrTokenSchema.index(
  { patientId: 1, status: 1 },
  {
    unique: true,
    partialFilterExpression: { status: "active" }
  }
);

export const QrTokenModel = model<QrTokenDocument>("QrToken", qrTokenSchema);
