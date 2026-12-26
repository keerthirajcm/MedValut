import type { HydratedDocument } from "mongoose";
import { nextSequence } from "../models/Counter";
import { PatientModel, type PatientDocument } from "../models/Patient";
import { UserModel, type UserDocument } from "../models/User";
import { HttpError } from "../utils/httpError";
import { hashPassword } from "../utils/crypto";

function normalizePhone(value: string): string {
  return value.replace(/[\s()-]/g, "").trim();
}

export interface PatientRegistrationInput {
  fullName: string;
  email: string;
  mobile: string;
  password: string;
}

export async function buildPatientCode(): Promise<string> {
  const sequence = await nextSequence("patient");
  const year = new Date().getFullYear();
  return `MV-${year}-${String(sequence).padStart(6, "0")}`;
}

function isDuplicateKeyError(error: unknown): boolean {
  return (
    error !== null &&
    typeof error === "object" &&
    "code" in error &&
    (error as { code?: number }).code === 11000
  );
}

/**
 * Creates a patient login and links it to the correct clinical profile.
 *
 * Root-cause fix: clinics may create a Patient record before the patient has a
 * login. Registration must attach the new account to that existing unlinked
 * record (same verified email, and phone when both are present) so doctor
 * uploads/reports remain visible in the patient's portal. A brand-new profile is
 * created only when no safe unambiguous match exists.
 */
export async function registerPatientAccount(
  input: PatientRegistrationInput
): Promise<{
  user: HydratedDocument<UserDocument>;
  patient: HydratedDocument<PatientDocument>;
}> {
  const email = input.email.trim().toLowerCase();
  const mobile = input.mobile.trim();
  const normalizedMobile = normalizePhone(mobile);
  const fullName = input.fullName.trim();

  const existing = await UserModel.exists({ email }).exec();

  if (existing) {
    throw new HttpError(
      409,
      "An account with this email already exists. Sign in instead."
    );
  }

  const candidates = await PatientModel.find({
    email,
    status: "active",
    $or: [{ userId: { $exists: false } }, { userId: null }]
  })
    .sort({ createdAt: -1 })
    .exec();

  const matches = candidates.filter((candidate) => {
    const candidatePhone = candidate.phone ? normalizePhone(candidate.phone) : "";
    if (!candidatePhone || !normalizedMobile) {
      return true;
    }
    return candidatePhone === normalizedMobile;
  });

  if (matches.length > 1) {
    throw new HttpError(
      409,
      "Multiple patient records match these details. Contact the clinic or administrator to link your account."
    );
  }

  const passwordHash = await hashPassword(input.password);
  let user: HydratedDocument<UserDocument>;

  try {
    user = await UserModel.create({
      email,
      name: fullName,
      role: "patient",
      passwordHash,
      status: "active"
    });
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      throw new HttpError(
        409,
        "An account with this email already exists. Sign in instead."
      );
    }

    throw error;
  }

  try {
    if (matches.length === 1) {
      const linked = await PatientModel.findOneAndUpdate(
        { _id: matches[0]._id, $or: [{ userId: { $exists: false } }, { userId: null }] },
        {
          $set: {
            userId: user._id,
            email,
            phone: matches[0].phone?.trim() || mobile,
            // Keep clinical identity stable; only fill missing display name.
            ...(matches[0].fullName?.trim() ? {} : { fullName })
          }
        },
        { new: true }
      ).exec();

      if (!linked) {
        throw new HttpError(
          409,
          "This patient record was just linked to another account. Sign in or contact support."
        );
      }

      return { user, patient: linked };
    }

    const patientCode = await buildPatientCode();
    const patient = await PatientModel.create({
      patientCode,
      fullName,
      email,
      phone: mobile,
      userId: user._id,
      // A self-registered patient owns their profile until a doctor documents
      // care. Only administrators can manage the QR card in that state.
      createdBy: user._id,
      allergies: []
    });

    return { user, patient };
  } catch (error) {
    // Keep the user table consistent if profile creation/linking fails.
    await UserModel.deleteOne({ _id: user._id }).exec();
    throw error;
  }
}
