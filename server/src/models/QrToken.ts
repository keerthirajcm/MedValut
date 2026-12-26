import { model, Schema, type Types } from "mongoose";
import { baseSchemaOptions } from "./common";

export interface QrTokenDocument {
  _id: Types.ObjectId;
  patientId: Types.ObjectId;
  tokenHash: string;
  tokenPrefix: string;
  tokenVersion: number;
  scheme: "hmac-sha256" | "random";
  status: "active" | "revoked";
  issuedAt: Date;
  rotatedAt?: Date;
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
    tokenVersion: { type: Number, default: 0 },
    scheme: {
      type: String,
      enum: ["hmac-sha256", "random"],
      default: "random"
    },
    status: {
      type: String,
      enum: ["active", "revoked"],
      default: "active"
    },
    issuedAt: { type: Date, default: Date.now },
    rotatedAt: { type: Date },
    revokedAt: { type: Date },
    revokedBy: { type: Schema.Types.ObjectId, ref: "User" }
  },
  baseSchemaOptions
);

// Retrieval is idempotent: the server re-derives the token from the patient's
// stable QR version and reuses the matching active row. Explicit rotation or
// revocation bumps the version and revokes every active row, so a previous
// printed token can never be issued again. The raw token is never stored.
//
// At most one row per patient may be active. This is the database-level guard
// that keeps concurrent retrieval/rotation requests from creating duplicate
// active cards; the service also reconciles a lost insert race.
qrTokenSchema.index(
  { patientId: 1, status: 1 },
  { unique: true, partialFilterExpression: { status: "active" } }
);
qrTokenSchema.index({ patientId: 1, tokenVersion: 1 });

export const QrTokenModel = model<QrTokenDocument>("QrToken", qrTokenSchema);
