import { model, Schema, type Types } from "mongoose";
import { baseSchemaOptions } from "./common";

export const PREAUTH_PURPOSES = ["authentication", "enrollment", "password_change"] as const;
export type PreAuthPurpose = (typeof PREAUTH_PURPOSES)[number];

/**
 * A password-verified but not yet fully authenticated login transaction.
 *
 * The raw transaction token lives only in an httpOnly cookie. The database
 * stores a SHA-256 hash, so a database reader cannot replay the cookie. The
 * transaction is bound to one user, role, and token version, expires quickly,
 * and can be consumed exactly once.
 */
export interface AuthTransactionDocument {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  role: "doctor" | "admin";
  tokenHash: string;
  purpose: PreAuthPurpose;
  tokenVersion: number;
  passwordVerifiedAt: Date;
  expiresAt: Date;
  consumedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const authTransactionSchema = new Schema<AuthTransactionDocument>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true
    },
    role: { type: String, enum: ["doctor", "admin"], required: true },
    tokenHash: { type: String, required: true, unique: true },
    purpose: {
      type: String,
      enum: PREAUTH_PURPOSES,
      required: true
    },
    tokenVersion: { type: Number, required: true, default: 0 },
    passwordVerifiedAt: { type: Date, required: true },
    expiresAt: { type: Date, required: true },
    consumedAt: { type: Date }
  },
  baseSchemaOptions
);

// Expired transactions are removed by MongoDB. Every lookup also checks
// expiresAt explicitly, so a stale row can never authorize a ceremony.
authTransactionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
authTransactionSchema.index({ userId: 1, consumedAt: 1, createdAt: -1 });

export const AuthTransactionModel = model<AuthTransactionDocument>(
  "AuthTransaction",
  authTransactionSchema
);
