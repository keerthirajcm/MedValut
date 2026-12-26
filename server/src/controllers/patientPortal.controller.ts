import type { Request, Response } from "express";
import { MedicalRecordModel } from "../models/MedicalRecord";
import { MedicalRecordAddendumModel } from "../models/MedicalRecordAddendum";
import { PrescriptionModel } from "../models/Prescription";
import { ReportModel } from "../models/Report";
import { REPORT_DOCTOR_POPULATE } from "./report.controller";
import type { PatientDocument } from "../models/Patient";
import { UserModel } from "../models/User";
import { HttpError } from "../utils/httpError";
import { assertObjectId } from "../utils/ids";
import { writeAudit } from "../utils/audit";
import { serializePatient } from "../utils/serializers";
import { getPatientByUserId } from "../services/access.service";
import { verifyRecordChain } from "../services/chain.service";
import { issueQrToken } from "../services/qr.service";
import { persistUpload } from "../services/storage.service";
import { hashPassword, verifyPassword } from "../utils/crypto";
import {
  SESSION_COOKIE,
  sessionCookieOptions,
  signSessionToken
} from "../utils/jwt";

function setQrResponseHeaders(res: Response): void {
  res.setHeader("Cache-Control", "no-store, max-age=0");
  res.setHeader("Pragma", "no-cache");
  res.setHeader("X-Content-Type-Options", "nosniff");
}

interface SelfProfileBody {
  fullName?: string;
  dateOfBirth?: string;
  sex?: "male" | "female" | "other";
  bloodGroup?: PatientDocument["bloodGroup"];
  phone?: string;
  address?: string;
  emergencyContactName?: string;
  emergencyContactPhone?: string;
  allergies?: string[];
}

export async function getMyProfile(
  req: Request,
  res: Response
): Promise<void> {
  const patient = await getPatientByUserId(req.user?.id as string);

  await writeAudit(req, {
    action: "patient.portal.profile.view",
    resourceType: "patient",
    resourceId: patient._id.toString(),
    patientId: patient._id.toString()
  });

  res.status(200).json({
    patient: serializePatient(patient),
    // The patient may view their own QR card, but rotation stays restricted to
    // the creating doctor or an administrator.
    canManageQrCard: false,
    canViewQrCard: true
  });
}

export async function getMyCard(
  req: Request,
  res: Response
): Promise<void> {
  const patient = await getPatientByUserId(req.user?.id as string);

  // Rendering the card is retrieval, not rotation. A new on-demand image is
  // produced and previously issued tokens remain valid until explicitly
  // revoked. Only the SHA-256 hash of the token is stored.
  const { qrToken, qrImage } = await issueQrToken(
    patient._id,
    req.user?.id as string,
    { rotate: false }
  );

  await writeAudit(req, {
    action: "patient.card.view",
    resourceType: "patient",
    resourceId: patient._id.toString(),
    patientId: patient._id.toString(),
    metadata: { rotated: false, scope: "self", tokenPrefix: qrToken.tokenPrefix }
  });

  setQrResponseHeaders(res);
  res.status(200).json({
    patient: serializePatient(patient),
    qrImage,
    issuedAt: qrToken.issuedAt.toISOString(),
    rotated: false
  });
}

export async function updateMyProfile(
  req: Request,
  res: Response
): Promise<void> {
  const patient = await getPatientByUserId(req.user?.id as string);
  const body = req.body as SelfProfileBody;
  const changedFields: string[] = [];

  const textFields = [
    "fullName",
    "phone",
    "address",
    "emergencyContactName",
    "emergencyContactPhone"
  ] as const;

  for (const field of textFields) {
    const value = body[field];

    if (value !== undefined) {
      (patient as unknown as Record<string, unknown>)[field] = value;
      changedFields.push(field);
    }
  }

  if (body.dateOfBirth) {
    patient.dateOfBirth = new Date(body.dateOfBirth);
    changedFields.push("dateOfBirth");
  }

  if (body.sex) {
    patient.sex = body.sex;
    changedFields.push("sex");
  }

  if (body.bloodGroup) {
    patient.bloodGroup = body.bloodGroup;
    changedFields.push("bloodGroup");
  }

  if (body.allergies !== undefined) {
    patient.allergies = body.allergies;
    changedFields.push("allergies");
  }

  if (req.file) {
    patient.photoFileId = await persistUpload({
      file: req.file,
      ownerType: "patient_photo",
      patientId: patient._id,
      uploadedBy: req.user?.id as string,
      subdirectory: "patients"
    });
    changedFields.push("photo");
  }

  await patient.save();

  await writeAudit(req, {
    action: "patient.profile.update",
    resourceType: "patient",
    resourceId: patient._id.toString(),
    patientId: patient._id.toString(),
    metadata: { fields: changedFields, scope: "self" }
  });

  res.status(200).json({ patient: serializePatient(patient) });
}

export async function changeMyPassword(
  req: Request,
  res: Response
): Promise<void> {
  const body = req.body as {
    currentPassword: string;
    newPassword: string;
  };

  const user = await UserModel.findById(req.user?.id)
    .select("+passwordHash")
    .exec();

  if (!user) {
    throw new HttpError(401, "Authentication required.");
  }

  const matches = await verifyPassword(body.currentPassword, user.passwordHash);

  if (!matches) {
    await writeAudit(req, {
      action: "auth.password.change.failed",
      resourceType: "auth",
      resourceId: user._id.toString(),
      metadata: { reason: "invalid_current_password" }
    });
    throw new HttpError(400, "Your current password is incorrect.");
  }

  user.passwordHash = await hashPassword(body.newPassword);
  user.tokenVersion += 1;
  await user.save();

  const token = signSessionToken({
    userId: user._id.toString(),
    role: user.role,
    tokenVersion: user.tokenVersion
  });

  res.cookie(SESSION_COOKIE, token, sessionCookieOptions);

  await writeAudit(req, {
    action: "auth.password.change",
    resourceType: "auth",
    resourceId: user._id.toString(),
    metadata: { revokedOtherSessions: true }
  });

  res.status(200).json({ success: true });
}

export async function listMyRecords(
  req: Request,
  res: Response
): Promise<void> {
  const patient = await getPatientByUserId(req.user?.id as string);

  const records = await MedicalRecordModel.find({
    patientId: patient._id,
    status: "finalized"
  })
    .populate("doctorId", "fullName specialization doctorId")
    .sort({ finalizedAt: -1, createdAt: -1 })
    .exec();

  await writeAudit(req, {
    action: "patient.portal.record.list",
    resourceType: "medicalRecord",
    patientId: patient._id.toString(),
    metadata: { returned: records.length, scope: "finalized_only" }
  });

  res.status(200).json({ records });
}

export async function getMyRecord(
  req: Request,
  res: Response
): Promise<void> {
  const patient = await getPatientByUserId(req.user?.id as string);
  const recordId = assertObjectId(req.params.id);

  const record = await MedicalRecordModel.findOne({
    _id: recordId,
    patientId: patient._id,
    status: "finalized"
  })
    .populate("doctorId", "fullName specialization doctorId")
    .exec();

  if (!record) {
    throw new HttpError(404, "Medical record not found.");
  }

  const [addenda, verification] = await Promise.all([
    MedicalRecordAddendumModel.find({ recordId: record._id })
      .populate("doctorId", "fullName specialization doctorId")
      .sort({ createdAt: 1 })
      .exec(),
    verifyRecordChain(record)
  ]);

  await writeAudit(req, {
    action: "patient.portal.record.view",
    resourceType: "medicalRecord",
    resourceId: record._id.toString(),
    patientId: patient._id.toString(),
    metadata: { addendaCount: addenda.length, integrityValid: verification.valid }
  });

  res.status(200).json({ record, addenda, verification });
}

export async function listMyReports(
  req: Request,
  res: Response
): Promise<void> {
  const patient = await getPatientByUserId(req.user?.id as string);

  const reports = await ReportModel.find({ patientId: patient._id })
    .populate("doctorId", REPORT_DOCTOR_POPULATE)
    .sort({ uploadedAt: -1, createdAt: -1 })
    .exec();

  await writeAudit(req, {
    action: "patient.portal.report.list",
    resourceType: "report",
    patientId: patient._id.toString(),
    metadata: { returned: reports.length }
  });

  res.status(200).json({ reports });
}

export async function listMyPrescriptions(
  req: Request,
  res: Response
): Promise<void> {
  const patient = await getPatientByUserId(req.user?.id as string);

  const prescriptions = await PrescriptionModel.find({
    patientId: patient._id
  })
    .populate("doctorId", "fullName specialization doctorId")
    .sort({ issuedAt: -1 })
    .exec();

  await writeAudit(req, {
    action: "patient.portal.prescription.list",
    resourceType: "prescription",
    patientId: patient._id.toString(),
    metadata: { returned: prescriptions.length }
  });

  res.status(200).json({ prescriptions });
}
