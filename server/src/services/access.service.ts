import { Types, type HydratedDocument } from "mongoose";
import { AccessGrantModel } from "../models/AccessGrant";
import { DoctorModel, type DoctorDocument } from "../models/Doctor";
import { MedicalRecordModel } from "../models/MedicalRecord";
import { PatientModel, type PatientDocument } from "../models/Patient";
import type { UserRole } from "../models/User";
import { env } from "../config/env";
import { HttpError } from "../utils/httpError";
import { refId } from "../utils/ids";
import { reconcilePatientIdentity } from "./patientIdentity.service";

export interface AccessActor {
  id: string;
  role: UserRole;
}

export async function getDoctorByUserId(
  userId: string
): Promise<HydratedDocument<DoctorDocument>> {
  const doctor = await DoctorModel.findOne({ userId }).exec();

  if (!doctor) {
    throw new HttpError(404, "Doctor profile not found for this account.");
  }

  return doctor;
}

export async function getPatientByUserId(
  userId: string
): Promise<HydratedDocument<PatientDocument>> {
  // Self-heal the historical split-identity case (portal account linked to an
  // empty self-registered row while clinical data lives on the clinic-created
  // row). The repair is a no-op unless the match is unambiguous and safe.
  try {
    const result = await reconcilePatientIdentity(userId);

    if (result.status === "conflict") {
      console.warn(
        `[patient-identity] Manual reconciliation required for user ${userId}: ${result.reason}`
      );
    }
  } catch (error) {
    console.error("[patient-identity] Reconciliation failed:", error);
  }

  const patient = await PatientModel.findOne({ userId }).exec();

  if (!patient || patient.status !== "active") {
    throw new HttpError(404, "Patient profile not found for this account.");
  }

  return patient;
}

export function isPatientCreator(
  doctor: DoctorDocument,
  patient: PatientDocument
): boolean {
  return patient.createdBy.toString() === doctor.userId.toString();
}

export async function hasActiveGrant(
  doctorId: Types.ObjectId,
  patientId: Types.ObjectId
): Promise<boolean> {
  const grant = await AccessGrantModel.exists({
    doctorId,
    patientId,
    expiresAt: { $gt: new Date() },
    revokedAt: null
  });

  return Boolean(grant);
}

export async function hasAuthoredPatientRecord(
  doctorId: Types.ObjectId,
  patientId: Types.ObjectId
): Promise<boolean> {
  const record = await MedicalRecordModel.exists({
    doctorId,
    patientId
  });

  return Boolean(record);
}

/**
 * Patient-level access used for the profile shell and for creating clinical
 * data. Permanent access is limited to records the doctor authored; creation
 * of a patient only gives access to that profile so the first record can be
 * started. Records from other doctors still require a live QR grant.
 */
export async function hasPatientAccess(
  doctor: DoctorDocument,
  patient: PatientDocument
): Promise<boolean> {
  if (isPatientCreator(doctor, patient)) {
    return true;
  }

  if (await hasActiveGrant(doctor._id, patient._id)) {
    return true;
  }

  return hasAuthoredPatientRecord(doctor._id, patient._id);
}

export async function assertPatientAccess(
  userId: string,
  patientId: string
): Promise<{
  doctor: HydratedDocument<DoctorDocument>;
  patient: HydratedDocument<PatientDocument>;
  hasGrant: boolean;
}> {
  const [doctor, patient] = await Promise.all([
    getDoctorByUserId(userId),
    PatientModel.findById(patientId).exec()
  ]);

  if (!patient) {
    throw new HttpError(404, "Patient not found.");
  }

  const allowed = await hasPatientAccess(doctor, patient);

  if (!allowed) {
    throw new HttpError(
      403,
      "Scan the patient's QR code to gain access."
    );
  }

  return {
    doctor,
    patient,
    hasGrant: await hasActiveGrant(doctor._id, patient._id)
  };
}

/**
 * Profile changes are limited to the creating doctor or a doctor holding a
 * live QR grant. An authored record alone does not grant profile write access.
 */
export async function assertPatientManageAccess(
  userId: string,
  patientId: string
): Promise<{
  doctor: HydratedDocument<DoctorDocument>;
  patient: HydratedDocument<PatientDocument>;
}> {
  const [doctor, patient] = await Promise.all([
    getDoctorByUserId(userId),
    PatientModel.findById(patientId).exec()
  ]);

  if (!patient) {
    throw new HttpError(404, "Patient not found.");
  }

  const allowed =
    isPatientCreator(doctor, patient) ||
    (await hasActiveGrant(doctor._id, patient._id));

  if (!allowed) {
    throw new HttpError(
      403,
      "Only the patient's creator or a doctor with a live QR grant can update this profile."
    );
  }

  return { doctor, patient };
}

export async function assertPatientCardAccess(
  user: { id: string; role: "doctor" | "admin" },
  patientId: string
): Promise<{
  patient: HydratedDocument<PatientDocument>;
  doctor?: HydratedDocument<DoctorDocument>;
}> {
  const patient = await PatientModel.findById(patientId).exec();

  if (!patient) {
    throw new HttpError(404, "Patient not found.");
  }

  if (user.role === "admin") {
    return { patient };
  }

  const doctor = await getDoctorByUserId(user.id);

  if (!isPatientCreator(doctor, patient)) {
    throw new HttpError(
      403,
      "Only the patient's creator or an administrator can manage the QR card."
    );
  }

  return { patient, doctor };
}

/**
 * QR card retrieval. Patients may view their own card, the creating doctor may
 * view the cards they created, and administrators may view any card. Rotation
 * stays restricted to the creating doctor or an administrator.
 */
export async function assertPatientCardView(
  user: { id: string; role: "doctor" | "admin" | "patient" },
  patientId: string
): Promise<{
  patient: HydratedDocument<PatientDocument>;
  doctor?: HydratedDocument<DoctorDocument>;
}> {
  if (user.role === "patient") {
    const patient = await PatientModel.findById(patientId).exec();

    if (!patient || patient.userId?.toString() !== user.id) {
      throw new HttpError(404, "Patient not found.");
    }

    return { patient };
  }

  return assertPatientCardAccess(
    { id: user.id, role: user.role },
    patientId
  );
}

/**
 * Record-level access. A doctor permanently retains access only to records
 * they authored. Records authored by another doctor require a live 30-minute
 * QR grant.
 */
export async function assertRecordAccess(
  userId: string,
  record: { doctorId: Types.ObjectId; patientId: Types.ObjectId }
): Promise<{ doctor: HydratedDocument<DoctorDocument> }> {
  const doctor = await getDoctorByUserId(userId);

  // The caller may pass a populated document; `refId` normalizes both
  // ObjectId refs and populated documents to the underlying identifier.
  if (refId(record.doctorId) === doctor._id.toString()) {
    return { doctor };
  }

  if (
    await hasActiveGrant(
      doctor._id,
      new Types.ObjectId(refId(record.patientId))
    )
  ) {
    return { doctor };
  }

  throw new HttpError(
    403,
    "This record belongs to another doctor. Scan the patient's QR code for temporary access."
  );
}

/**
 * Access check for report and prescription rows. The authoring doctor retains
 * permanent access; any other doctor needs a live QR grant.
 */
export async function assertAuthoredResourceAccess(
  userId: string,
  resource: {
    doctorId: Types.ObjectId;
    patientId: Types.ObjectId;
    label: string;
  }
): Promise<{ doctor: HydratedDocument<DoctorDocument> }> {
  const doctor = await getDoctorByUserId(userId);

  if (refId(resource.doctorId) === doctor._id.toString()) {
    return { doctor };
  }

  if (
    await hasActiveGrant(
      doctor._id,
      new Types.ObjectId(refId(resource.patientId))
    )
  ) {
    return { doctor };
  }

  throw new HttpError(
    403,
    `This ${resource.label} belongs to another doctor. Scan the patient's QR code for temporary access.`
  );
}

export async function assertRecordMatchesPatient(
  recordId: string | undefined,
  patientId: string,
  userId?: string
): Promise<void> {
  if (!recordId) {
    return;
  }

  const record = await MedicalRecordModel.findById(recordId)
    .select("patientId doctorId")
    .exec();

  if (!record) {
    throw new HttpError(400, "The selected medical record was not found.");
  }

  if (record.patientId.toString() !== patientId) {
    throw new HttpError(
      400,
      "The selected medical record does not belong to this patient."
    );
  }

  if (userId) {
    await assertRecordAccess(userId, record);
  }
}

export async function grantPatientAccess(input: {
  doctorId: Types.ObjectId;
  patientId: Types.ObjectId;
  source: "qr_scan" | "patient_created" | "treatment";
}): Promise<Date> {
  const expiresAt = new Date(
    Date.now() + env.accessGrantMinutes * 60 * 1000
  );

  await AccessGrantModel.create({
    doctorId: input.doctorId,
    patientId: input.patientId,
    source: input.source,
    expiresAt
  });

  return expiresAt;
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export async function listAccessiblePatients(
  doctor: DoctorDocument,
  search?: string
): Promise<HydratedDocument<PatientDocument>[]> {
  const [grants, records] = await Promise.all([
    AccessGrantModel.find({
      doctorId: doctor._id,
      expiresAt: { $gt: new Date() },
      revokedAt: null
    }).distinct("patientId"),
    MedicalRecordModel.distinct("patientId", { doctorId: doctor._id })
  ]);

  const ids = new Set<string>([
    ...grants.map((id) => id.toString()),
    ...records.map((id) => id.toString())
  ]);

  // Creator access only exposes the profile shell. Record contents are still
  // filtered per record in the controllers.
  const patients = await PatientModel.find({
    $or: [
      { createdBy: doctor.userId },
      { _id: { $in: [...ids] } }
    ]
  }).exec();

  const term = search?.trim();

  if (!term) {
    return patients
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .slice(0, 100);
  }

  const regex = new RegExp(escapeRegex(term), "i");

  return patients
    .filter(
      (patient) =>
        regex.test(patient.fullName) || regex.test(patient.patientCode)
    )
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
    .slice(0, 100);
}
