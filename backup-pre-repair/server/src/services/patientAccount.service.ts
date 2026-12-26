import type { HydratedDocument } from "mongoose";
import { nextSequence } from "../models/Counter";
import { PatientModel, type PatientDocument } from "../models/Patient";
import { UserModel, type UserDocument } from "../models/User";
import { HttpError } from "../utils/httpError";
import { hashPassword } from "../utils/crypto";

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
 * Creates a patient login and its linked clinical profile. The role is always
 * assigned here on the server; callers cannot request doctor or admin access.
 */
export async function registerPatientAccount(
  input: PatientRegistrationInput
): Promise<{
  user: HydratedDocument<UserDocument>;
  patient: HydratedDocument<PatientDocument>;
}> {
  const email = input.email.trim().toLowerCase();
  const existing = await UserModel.exists({ email }).exec();

  if (existing) {
    throw new HttpError(
      409,
      "An account with this email already exists. Sign in instead."
    );
  }

  const passwordHash = await hashPassword(input.password);
  let user: HydratedDocument<UserDocument>;

  try {
    user = await UserModel.create({
      email,
      name: input.fullName.trim(),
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
    const patientCode = await buildPatientCode();
    const patient = await PatientModel.create({
      patientCode,
      fullName: input.fullName.trim(),
      email,
      phone: input.mobile.trim(),
      userId: user._id,
      // A self-registered patient owns their profile until a doctor documents
      // care. Only administrators can manage the QR card in that state.
      createdBy: user._id,
      allergies: []
    });

    return { user, patient };
  } catch (error) {
    // Keep the user table consistent if profile creation fails.
    await UserModel.deleteOne({ _id: user._id }).exec();
    throw error;
  }
}
