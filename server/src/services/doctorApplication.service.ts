import { Types } from "mongoose";
import { CounterModel } from "../models/Counter";
import { createOpaqueToken, sha256 } from "../utils/crypto";

export async function buildApplicationRef(): Promise<string> {
  const year = new Date().getFullYear();
  // Use atomic counter to avoid collisions; independent from Doctor IDs.
  const counter = await CounterModel.findByIdAndUpdate(
    `doctor_application_${year}`,
    { $inc: { seq: 1 } },
    { returnDocument: "after", upsert: true, setDefaultsOnInsert: true }
  ).exec();
  const seq = counter?.seq ?? 1;
  return `MV-APP-${year}-${String(seq).padStart(6, "0")}`;
}

export function createEmailVerificationToken() {
  const raw = createOpaqueToken("mvdv_");
  return {
    raw,
    hash: sha256(raw),
    expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000)
  };
}

export function createTrackingToken() {
  const raw = createOpaqueToken("mvtrack_");
  return { raw, hash: sha256(raw) };
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function canSubmitApplication(status: string): boolean {
  return ["pending_email_verification", "submitted", "correction_required", "under_review"].includes(status);
}

export function hasRequiredDocuments(docTypes: string[]): boolean {
  const required = [
    "medical_degree",
    "medical_council_registration",
    "government_id",
    "profile_photo"
  ];
  return required.every((type) => docTypes.includes(type));
}

export function isOwnedByTrackingToken(token: string, hash?: string | null): boolean {
  if (!hash) return false;
  return sha256(token) === hash;
}

export function toObjectId(id: string) {
  return new Types.ObjectId(id);
}
