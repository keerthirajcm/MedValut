import { model, Schema, type Types } from "mongoose";
import { baseSchemaOptions } from "./common";

export const WEBAUTHN_CHALLENGE_TYPES = ["registration", "authentication"] as const;
export type WebAuthnChallengeType =
  (typeof WEBAUTHN_CHALLENGE_TYPES)[number];

export interface WebAuthnChallengeDocument {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  challenge: string;
  type: WebAuthnChallengeType;
  // Present only for ceremonies started from a password-verified pre-auth
  // transaction. This binds the challenge to that exact login attempt.
  preAuthId?: Types.ObjectId;
  expiresAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const webAuthnChallengeSchema = new Schema<WebAuthnChallengeDocument>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true
    },
    challenge: { type: String, required: true },
    type: { type: String, enum: WEBAUTHN_CHALLENGE_TYPES, required: true },
    preAuthId: {
      type: Schema.Types.ObjectId,
      ref: "AuthTransaction",
      index: true
    },
    expiresAt: { type: Date, required: true }
  },
  baseSchemaOptions
);

// Mongo removes expired challenges in the background. Verification also checks
// expiresAt explicitly so an expired row can never be replayed.
webAuthnChallengeSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
webAuthnChallengeSchema.index({ userId: 1, type: 1, createdAt: -1 });
webAuthnChallengeSchema.index({ preAuthId: 1, type: 1 });

export const WebAuthnChallengeModel = model<WebAuthnChallengeDocument>(
  "WebAuthnChallenge",
  webAuthnChallengeSchema
);
