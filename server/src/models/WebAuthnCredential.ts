import { model, Schema, type Types } from "mongoose";
import { baseSchemaOptions } from "./common";

export interface WebAuthnCredentialDocument {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  credentialId: string;
  publicKey: Buffer;
  counter: number;
  transports: string[];
  deviceType: "singleDevice" | "multiDevice";
  backedUp: boolean;
  friendlyName?: string;
  status: "active" | "revoked";
  lastUsedAt?: Date;
  revokedAt?: Date;
  revokedBy?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const webAuthnCredentialSchema = new Schema<WebAuthnCredentialDocument>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true
    },
    credentialId: { type: String, required: true, unique: true },
    // The public key is not a secret, but it is never needed by list endpoints,
    // so it is excluded unless a verification query explicitly selects it.
    publicKey: { type: Buffer, required: true, select: false },
    counter: { type: Number, default: 0, min: 0 },
    transports: { type: [String], default: [] },
    deviceType: {
      type: String,
      enum: ["singleDevice", "multiDevice"],
      required: true
    },
    backedUp: { type: Boolean, default: false },
    friendlyName: { type: String, trim: true, maxlength: 60 },
    status: {
      type: String,
      enum: ["active", "revoked"],
      default: "active"
    },
    lastUsedAt: { type: Date },
    revokedAt: { type: Date },
    revokedBy: { type: Schema.Types.ObjectId, ref: "User" }
  },
  baseSchemaOptions
);

webAuthnCredentialSchema.index({ userId: 1, status: 1 });

export const WebAuthnCredentialModel = model<WebAuthnCredentialDocument>(
  "WebAuthnCredential",
  webAuthnCredentialSchema
);
