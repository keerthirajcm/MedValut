import type { Request, Response } from "express";
import { AuditLogModel } from "../models/AuditLog";
import { MedicalRecordModel } from "../models/MedicalRecord";
import { MedicalRecordAddendumModel } from "../models/MedicalRecordAddendum";
import { HttpError } from "../utils/httpError";
import { assertObjectId, refId } from "../utils/ids";
import { writeAudit } from "../utils/audit";

export async function listFinalizedRecords(
  req: Request,
  res: Response
): Promise<void> {
  const { page, limit } = req.query as unknown as {
    page: number;
    limit: number;
  };

  const [records, total] = await Promise.all([
    MedicalRecordModel.find({ status: "finalized" })
      .populate(
        "patientId",
        "fullName patientCode bloodGroup photoFileId dateOfBirth"
      )
      .populate("doctorId", "fullName specialization licenseNumber")
      .sort({ finalizedAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .exec(),
    MedicalRecordModel.countDocuments({ status: "finalized" })
  ]);

  await writeAudit(req, {
    action: "record.list",
    resourceType: "medicalRecord",
    metadata: {
      scope: "admin_finalized",
      page,
      limit,
      returned: records.length,
      total
    }
  });

  res.status(200).json({
    records,
    pagination: { page, limit, total }
  });
}

export async function getFinalizedRecord(
  req: Request,
  res: Response
): Promise<void> {
  const recordId = assertObjectId(req.params.id);

  const record = await MedicalRecordModel.findOne({
    _id: recordId,
    status: "finalized"
  })
    .populate(
      "patientId",
      "fullName patientCode bloodGroup photoFileId dateOfBirth sex"
    )
    .populate("doctorId", "fullName specialization licenseNumber")
    .exec();

  if (!record) {
    throw new HttpError(404, "Finalized record not found.");
  }

  const [addenda, auditTrail] = await Promise.all([
    MedicalRecordAddendumModel.find({ recordId: record._id })
      .populate("doctorId", "fullName specialization")
      .sort({ createdAt: 1 })
      .exec(),
    AuditLogModel.find({
      $or: [
        { resourceType: "medicalRecord", resourceId: record._id },
        { resourceType: "medicalRecord", patientId: record.patientId }
      ]
    })
      .populate("actorId", "name email role")
      .sort({ createdAt: 1 })
      .exec()
  ]);

  await writeAudit(req, {
    action: "record.view",
    resourceType: "medicalRecord",
    resourceId: record._id.toString(),
    patientId: refId(record.patientId),
    metadata: {
      scope: "admin_finalized",
      addendaCount: addenda.length,
      auditEntryCount: auditTrail.length
    }
  });

  res.status(200).json({ record, addenda, auditTrail });
}
