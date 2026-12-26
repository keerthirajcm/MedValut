import type { Request, Response } from "express";
import { AccessGrantModel } from "../models/AccessGrant";
import { PatientModel, type BloodGroup } from "../models/Patient";
import { HttpError } from "../utils/httpError";
import { writeAudit } from "../utils/audit";
import { serializePatient } from "../utils/serializers";
import { assertObjectId } from "../utils/ids";
import {
  assertPatientAccess,
  assertPatientCardAccess,
  assertPatientManageAccess,
  getDoctorByUserId,
  isPatientCreator,
  listAccessiblePatients
} from "../services/access.service";
import { persistUpload } from "../services/storage.service";
import { buildPatientCode } from "../services/patientAccount.service";
import { issueQrToken } from "../services/qr.service";

interface PatientBody {
  fullName?: string;
  dateOfBirth?: string;
  sex?: "male" | "female" | "other";
  bloodGroup?: BloodGroup;
  phone?: string;
  email?: string;
  address?: string;
  emergencyContactName?: string;
  emergencyContactPhone?: string;
  allergies?: string[];
}

function setQrResponseHeaders(res: Response): void {
  res.setHeader("Cache-Control", "no-store, max-age=0");
  res.setHeader("Pragma", "no-cache");
  res.setHeader("X-Content-Type-Options", "nosniff");
}

export async function listPatients(
  req: Request,
  res: Response
): Promise<void> {
  const doctor = await getDoctorByUserId(req.user?.id as string);
  const search =
    typeof req.query.search === "string" ? req.query.search : undefined;
  const patients = await listAccessiblePatients(doctor, search);

  await writeAudit(req, {
    action: "patient.list",
    resourceType: "patient",
    metadata: { returned: patients.length, searched: Boolean(search) }
  });

  res.status(200).json({ patients: patients.map(serializePatient) });
}

export async function createPatient(
  req: Request,
  res: Response
): Promise<void> {
  const body = req.body as PatientBody;

  if (!body.fullName || !body.dateOfBirth || !body.sex || !body.bloodGroup) {
    throw new HttpError(400, "Required patient details are missing.");
  }

  const doctor = await getDoctorByUserId(req.user?.id as string);
  const patientCode = await buildPatientCode();

  const patient = await PatientModel.create({
    patientCode,
    fullName: body.fullName,
    dateOfBirth: new Date(body.dateOfBirth),
    sex: body.sex,
    bloodGroup: body.bloodGroup,
    phone: body.phone,
    email: body.email,
    address: body.address,
    emergencyContactName: body.emergencyContactName,
    emergencyContactPhone: body.emergencyContactPhone,
    allergies: body.allergies ?? [],
    createdBy: doctor.userId
  });

  if (req.file) {
    const photoFileId = await persistUpload({
      file: req.file,
      ownerType: "patient_photo",
      patientId: patient._id,
      uploadedBy: req.user?.id as string,
      subdirectory: "patients"
    });
    patient.photoFileId = photoFileId;
    await patient.save();
  }

  const { qrImage } = await issueQrToken(
    patient._id,
    req.user?.id as string
  );

  await writeAudit(req, {
    action: "patient.create",
    resourceType: "patient",
    resourceId: patient._id.toString(),
    patientId: patient._id.toString(),
    metadata: {
      patientCode: patient.patientCode,
      recordAccess: "author_only_plus_qr_grant"
    }
  });

  setQrResponseHeaders(res);
  res.status(201).json({
    patient: serializePatient(patient),
    qrImage,
    // Patient creation itself does not grant access to other doctors' records.
    accessExpiresAt: null
  });
}

export async function getPatient(
  req: Request,
  res: Response
): Promise<void> {
  const patientId = assertObjectId(req.params.id);
  const { doctor, patient, hasGrant } = await assertPatientAccess(
    req.user?.id as string,
    patientId
  );

  const grant = hasGrant
    ? await AccessGrantModel.findOne({
        doctorId: doctor._id,
        patientId: patient._id,
        expiresAt: { $gt: new Date() },
        revokedAt: null
      })
        .sort({ expiresAt: -1 })
        .exec()
    : null;

  await writeAudit(req, {
    action: "patient.view",
    resourceType: "patient",
    resourceId: patient._id.toString(),
    patientId: patient._id.toString(),
    metadata: { accessScope: hasGrant ? "qr_grant" : "author_or_creator" }
  });

  res.status(200).json({
    patient: serializePatient(patient),
    accessExpiresAt: grant ? grant.expiresAt.toISOString() : null,
    canManageQrCard: isPatientCreator(doctor, patient)
  });
}

export async function updatePatient(
  req: Request,
  res: Response
): Promise<void> {
  const patientId = assertObjectId(req.params.id);
  const { patient } = await assertPatientManageAccess(
    req.user?.id as string,
    patientId
  );
  const body = req.body as PatientBody;
  const changedFields: string[] = [];

  const textFields: Array<keyof PatientBody> = [
    "fullName",
    "phone",
    "email",
    "address",
    "emergencyContactName",
    "emergencyContactPhone"
  ];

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
    action: "patient.update",
    resourceType: "patient",
    resourceId: patient._id.toString(),
    patientId: patient._id.toString(),
    metadata: { fields: changedFields }
  });

  res.status(200).json({ patient: serializePatient(patient) });
}

export async function getPatientCard(
  req: Request,
  res: Response
): Promise<void> {
  const patientId = assertObjectId(req.params.id);
  const { patient } = await assertPatientCardAccess(
    {
      id: req.user?.id as string,
      role: req.user?.role === "admin" ? "admin" : "doctor"
    },
    patientId
  );

  // The raw token is not persisted, so a fresh token is generated for every
  // card view. The previous QR code is revoked immediately.
  const { qrToken, qrImage } = await issueQrToken(
    patient._id,
    req.user?.id as string
  );

  await writeAudit(req, {
    action: "patient.card.view",
    resourceType: "patient",
    resourceId: patient._id.toString(),
    patientId: patient._id.toString(),
    metadata: { rotated: true, tokenPrefix: qrToken.tokenPrefix }
  });

  setQrResponseHeaders(res);
  res.status(200).json({
    patient: serializePatient(patient),
    qrImage,
    issuedAt: qrToken.issuedAt.toISOString(),
    rotated: true
  });
}

export async function rotatePatientQr(
  req: Request,
  res: Response
): Promise<void> {
  const patientId = assertObjectId(req.params.id);
  const { patient } = await assertPatientCardAccess(
    {
      id: req.user?.id as string,
      role: req.user?.role === "admin" ? "admin" : "doctor"
    },
    patientId
  );

  const { qrToken, qrImage } = await issueQrToken(
    patient._id,
    req.user?.id as string
  );

  await writeAudit(req, {
    action: "qr.rotate",
    resourceType: "patient",
    resourceId: patient._id.toString(),
    patientId: patient._id.toString(),
    metadata: { tokenPrefix: qrToken.tokenPrefix }
  });

  setQrResponseHeaders(res);
  res.status(200).json({
    qrImage,
    issuedAt: qrToken.issuedAt.toISOString()
  });
}
