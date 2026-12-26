import { Types } from "mongoose";
import { AccessGrantModel } from "../models/AccessGrant";
import { AppointmentModel } from "../models/Appointment";
import { AuditLogModel } from "../models/AuditLog";
import { FileAssetModel } from "../models/FileAsset";
import { MedicalRecordModel } from "../models/MedicalRecord";
import { PatientModel, type PatientDocument } from "../models/Patient";
import { PrescriptionModel } from "../models/Prescription";
import { QrTokenModel } from "../models/QrToken";
import { ReportModel } from "../models/Report";
import { UserModel } from "../models/User";

export interface PatientIdentityReconciliation {
  status: "noop" | "reconciled" | "conflict";
  patientId?: string;
  duplicatePatientId?: string;
  reason?: string;
}

export function normalizePatientEmail(value: string | undefined | null): string {
  return value?.trim().toLowerCase() ?? "";
}

export function normalizePatientPhone(value: string | undefined | null): string {
  return value?.replace(/[\s()-]/g, "").trim() ?? "";
}

/**
 * Finds an existing clinical record by email. Used when staff create a patient
 * so a second record is not created for a person who already has a profile
 * (and possibly a portal account).
 */
export async function findPatientByEmail(
  email: string | undefined | null
): Promise<PatientDocument | null> {
  const normalized = normalizePatientEmail(email);

  if (!normalized) {
    return null;
  }

  return PatientModel.findOne({ email: normalized }).exec();
}

async function countImmutableArtifacts(patientId: Types.ObjectId): Promise<number> {
  const [reports, prescriptions, records] = await Promise.all([
    ReportModel.countDocuments({ patientId }).exec(),
    PrescriptionModel.countDocuments({ patientId }).exec(),
    MedicalRecordModel.countDocuments({ patientId }).exec()
  ]);

  return reports + prescriptions + records;
}

/**
 * Repairs the split-identity data corruption where a patient registered after
 * a doctor had already created their clinical record. In that case the portal
 * account points at an empty self-registered Patient row while every report /
 * prescription / record lives on the clinical row created by the clinic.
 *
 * The merge is only performed when it is unambiguous and safe:
 *  - the logged-in user is an active patient account;
 *  - the currently linked profile has the same email as the account;
 *  - exactly one other active, unlinked profile has the same email AND phone;
 *  - the currently linked profile contains no immutable clinical artifacts
 *    (moving those would break report/prescription/record immutability).
 *
 * Only mutable links (appointments, grants, file assets, QR tokens) are moved.
 * The clinical profile keeps its patient code and all immutable artifacts.
 */
export async function reconcilePatientIdentity(
  userId: string,
  options: { actorRole?: string } = {}
): Promise<PatientIdentityReconciliation> {
  const user = await UserModel.findById(userId).exec();

  if (!user || user.role !== "patient" || user.status !== "active") {
    return { status: "noop", reason: "not_an_active_patient_account" };
  }

  const linked = await PatientModel.findOne({ userId: user._id }).exec();

  if (!linked) {
    return { status: "noop", reason: "no_linked_patient_profile" };
  }

  const accountEmail = normalizePatientEmail(user.email);
  const linkedEmail = normalizePatientEmail(linked.email);

  // A manually linked profile with different contact details is left alone.
  if (!accountEmail || linkedEmail !== accountEmail) {
    return { status: "noop", reason: "linked_profile_contact_mismatch" };
  }

  const linkedPhone = normalizePatientPhone(linked.phone);

  if (!linkedPhone) {
    return { status: "noop", reason: "missing_phone_on_linked_profile" };
  }

  const candidates = await PatientModel.find({
    email: accountEmail,
    status: "active",
    _id: { $ne: linked._id },
    $or: [{ userId: { $exists: false } }, { userId: null }]
  }).exec();

  const matches = candidates.filter(
    (candidate) => normalizePatientPhone(candidate.phone) === linkedPhone
  );

  if (matches.length === 0) {
    return { status: "noop", reason: "no_matching_clinical_profile" };
  }

  if (matches.length > 1) {
    return {
      status: "conflict",
      reason: "multiple_matching_clinical_profiles"
    };
  }

  const canonical = matches[0];
  const immutableArtifacts = await countImmutableArtifacts(linked._id);

  if (immutableArtifacts > 0) {
    return {
      status: "conflict",
      duplicatePatientId: linked._id.toString(),
      reason: "linked_profile_contains_immutable_clinical_data"
    };
  }

  // Preserve the clinical profile's identity; fill only missing demographics.
  const demographicUpdates: Record<string, unknown> = {};
  const fillable: Array<keyof PatientDocument> = [
    "dateOfBirth",
    "sex",
    "bloodGroup",
    "address",
    "emergencyContactName",
    "emergencyContactPhone",
    "phone",
    "email",
    "photoFileId"
  ];

  for (const field of fillable) {
    if (
      (canonical[field] === undefined || canonical[field] === null) &&
      linked[field] !== undefined &&
      linked[field] !== null
    ) {
      demographicUpdates[field] = linked[field];
    }
  }

  const mergedAllergies = Array.from(
    new Set([...(canonical.allergies ?? []), ...(linked.allergies ?? [])])
  );

  if (mergedAllergies.length !== (canonical.allergies ?? []).length) {
    demographicUpdates.allergies = mergedAllergies;
  }

  // Free the unique userId slot first, then atomically claim it on the clinical
  // profile. If the claim fails we restore the old link so the account keeps
  // working exactly as before.
  await PatientModel.updateOne(
    { _id: linked._id },
    { $unset: { userId: 1 } }
  ).exec();

  const claimed = await PatientModel.findOneAndUpdate(
    {
      _id: canonical._id,
      $or: [{ userId: { $exists: false } }, { userId: null }]
    },
    { $set: { userId: user._id, ...demographicUpdates } },
    { returnDocument: "after" }
  ).exec();

  if (!claimed) {
    await PatientModel.updateOne(
      { _id: linked._id },
      { $set: { userId: user._id } }
    ).exec();

    return {
      status: "conflict",
      duplicatePatientId: linked._id.toString(),
      reason: "clinical_profile_was_linked_concurrently"
    };
  }

  // Move only mutable links. Immutable clinical artifacts already live on the
  // canonical profile (otherwise the merge was rejected above).
  const appointments = await AppointmentModel.find({
    patientId: linked._id
  }).exec();

  for (const appointment of appointments) {
    if (appointment.status === "booked") {
      const clash = await AppointmentModel.exists({
        doctorId: appointment.doctorId,
        patientId: canonical._id,
        date: appointment.date,
        startTime: appointment.startTime,
        status: "booked"
      });

      if (clash) {
        // Keep history without violating the one-booking-per-slot index.
        appointment.status = "cancelled";
      }
    }

    appointment.patientId = canonical._id;
    await appointment.save();
  }

  await Promise.all([
    AccessGrantModel.updateMany(
      { patientId: linked._id },
      { $set: { patientId: canonical._id } }
    ).exec(),
    FileAssetModel.updateMany(
      { patientId: linked._id },
      { $set: { patientId: canonical._id } }
    ).exec(),
    QrTokenModel.deleteMany({ patientId: linked._id }).exec()
  ]);

  // The self-registered shell is empty once its links have moved. Removing it
  // prevents it from being matched again by registration or staff creation.
  await PatientModel.deleteOne({ _id: linked._id }).exec();

  try {
    await AuditLogModel.create({
      actorId: user._id,
      actorRole: options.actorRole ?? "patient",
      action: "patient.identity.reconciled",
      resourceType: "patient",
      resourceId: claimed._id,
      patientId: claimed._id,
      metadata: {
        reason: "split_patient_identity",
        canonicalPatientId: claimed._id.toString(),
        canonicalPatientCode: claimed.patientCode,
        duplicatePatientId: linked._id.toString(),
        duplicatePatientCode: linked.patientCode
      }
    });
  } catch (error) {
    console.error("[patient-identity] Failed to audit reconciliation:", error);
  }

  return {
    status: "reconciled",
    patientId: claimed._id.toString(),
    duplicatePatientId: linked._id.toString()
  };
}
