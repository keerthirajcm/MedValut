import type { Request, Response } from "express";
import { AccessGrantModel } from "../models/AccessGrant";
import { PatientModel } from "../models/Patient";
import { env } from "../config/env";
import { HttpError } from "../utils/httpError";
import { writeAudit } from "../utils/audit";
import { assertObjectId } from "../utils/ids";
import {
  assertPatientAccess,
  getDoctorByUserId,
  grantPatientAccess
} from "../services/access.service";
import { verifyQrToken } from "../services/qr.service";
import { serializePatient } from "../utils/serializers";

export async function verifyQr(req: Request, res: Response): Promise<void> {
  const { token } = req.body as { token: string };

  const doctor = await getDoctorByUserId(req.user?.id as string);

  let patientId: string;

  try {
    const result = await verifyQrToken(token);
    patientId = result.patientId.toString();
  } catch (error) {
    await writeAudit(req, {
      action: "qr.verify.failed",
      resourceType: "qrToken",
      metadata: { reason: "invalid_or_inactive" }
    });
    throw error;
  }

  const patient = await PatientModel.findById(patientId).exec();

  if (!patient) {
    throw new HttpError(400, "This QR code is not valid or is no longer active.");
  }

  const accessExpiresAt = await grantPatientAccess({
    doctorId: doctor._id,
    patientId: patient._id,
    source: "qr_scan"
  });

  await writeAudit(req, {
    action: "qr.verify.success",
    resourceType: "patient",
    resourceId: patient._id.toString(),
    patientId: patient._id.toString(),
    metadata: { grantMinutes: env.accessGrantMinutes }
  });

  res.status(200).json({
    patient: serializePatient(patient),
    accessExpiresAt: accessExpiresAt.toISOString()
  });
}

export async function accessStatus(
  req: Request,
  res: Response
): Promise<void> {
  const doctor = await getDoctorByUserId(req.user?.id as string);
  const patientId = assertObjectId(req.params.id);
  await assertPatientAccess(req.user?.id as string, patientId);

  const grant = await AccessGrantModel.findOne({
    doctorId: doctor._id,
    patientId,
    expiresAt: { $gt: new Date() },
    revokedAt: null
  })
    .sort({ expiresAt: -1 })
    .exec();

  await writeAudit(req, {
    action: "patient.access.view",
    resourceType: "patient",
    resourceId: patientId,
    patientId
  });

  res.status(200).json({
    accessExpiresAt: grant ? grant.expiresAt.toISOString() : null
  });
}
