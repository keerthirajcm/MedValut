import type { Request, Response } from "express";
import { MedicalRecordModel } from "../models/MedicalRecord";
import { MedicalRecordAddendumModel } from "../models/MedicalRecordAddendum";
import { PrescriptionModel } from "../models/Prescription";
import { ReportModel } from "../models/Report";
import { HttpError } from "../utils/httpError";
import { assertObjectId } from "../utils/ids";
import { writeAudit } from "../utils/audit";
import { serializePatient } from "../utils/serializers";
import { getPatientByUserId } from "../services/access.service";
import { verifyRecordChain } from "../services/chain.service";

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
    // QR card retrieval is restricted to the patient-creating doctor or an
    // administrator. Patients can see their medical ID but not the raw token.
    canManageQrCard: false
  });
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
    .populate("doctorId", "fullName specialization")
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
    .populate("doctorId", "fullName specialization")
    .exec();

  if (!record) {
    throw new HttpError(404, "Medical record not found.");
  }

  const [addenda, verification] = await Promise.all([
    MedicalRecordAddendumModel.find({ recordId: record._id })
      .populate("doctorId", "fullName specialization")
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
    .populate("doctorId", "fullName specialization")
    .sort({ uploadedAt: -1 })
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
    .populate("doctorId", "fullName specialization")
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
