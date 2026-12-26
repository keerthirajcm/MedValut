import { Types } from "mongoose";
import type { Request, Response } from "express";
import { FileAssetModel } from "../models/FileAsset";
import { ReportModel, type ReportCategory } from "../models/Report";
import { assertObjectId, optionalObjectId } from "../utils/ids";
import { HttpError } from "../utils/httpError";
import { writeAudit } from "../utils/audit";
import { sendStoredFile } from "../utils/sendFile";
import {
  assertAuthoredResourceAccess,
  assertPatientAccess,
  assertRecordMatchesPatient,
  getPatientByUserId
} from "../services/access.service";
import { persistUpload } from "../services/storage.service";

export async function listPatientReports(
  req: Request,
  res: Response
): Promise<void> {
  const patientId = assertObjectId(req.params.id);
  const { doctor, hasGrant } = await assertPatientAccess(
    req.user?.id as string,
    patientId
  );

  const reportFilter = hasGrant
    ? { patientId }
    : { patientId, doctorId: doctor._id };

  const reports = await ReportModel.find(reportFilter)
    .populate("doctorId", "fullName specialization")
    .sort({ uploadedAt: -1 })
    .exec();

  await writeAudit(req, {
    action: "report.list",
    resourceType: "report",
    patientId,
    metadata: {
      returned: reports.length,
      scope: hasGrant ? "qr_grant_all_reports" : "authored_reports"
    }
  });

  res.status(200).json({ reports });
}

export async function uploadReport(
  req: Request,
  res: Response
): Promise<void> {
  const patientId = assertObjectId(req.params.id);
  const { doctor } = await assertPatientAccess(
    req.user?.id as string,
    patientId
  );
  const body = req.body as {
    category: ReportCategory;
    description: string;
    recordId?: string;
  };

  if (!req.file) {
    throw new HttpError(400, "Choose a report file to upload.");
  }

  await assertRecordMatchesPatient(
    body.recordId,
    patientId,
    req.user?.id as string
  );

  const fileId = await persistUpload({
    file: req.file,
    ownerType: "report",
    patientId,
    uploadedBy: req.user?.id as string,
    subdirectory: "reports"
  });

  const report = await ReportModel.create({
    patientId: new Types.ObjectId(patientId),
    doctorId: doctor._id,
    recordId: optionalObjectId(body.recordId),
    category: body.category,
    description: body.description,
    fileId,
    uploadedAt: new Date()
  });

  await writeAudit(req, {
    action: "report.upload",
    resourceType: "report",
    resourceId: report._id.toString(),
    patientId,
    metadata: { category: report.category }
  });

  res.status(201).json({ report });
}

export async function downloadReportFile(
  req: Request,
  res: Response
): Promise<void> {
  const reportId = assertObjectId(req.params.id);
  const report = await ReportModel.findById(reportId).exec();

  if (!report) {
    throw new HttpError(404, "Report not found.");
  }

  if (req.user?.role === "patient") {
    const patient = await getPatientByUserId(req.user.id);

    if (report.patientId.toString() !== patient._id.toString()) {
      throw new HttpError(404, "Report not found.");
    }
  } else if (req.user?.role !== "admin") {
    await assertAuthoredResourceAccess(req.user?.id as string, {
      doctorId: report.doctorId,
      patientId: report.patientId,
      label: "report"
    });
  }

  const file = await FileAssetModel.findById(report.fileId).exec();

  if (
    !file ||
    file.ownerType !== "report" ||
    file.patientId?.toString() !== report.patientId.toString()
  ) {
    throw new HttpError(404, "Report file not found.");
  }

  await writeAudit(req, {
    action: "report.download",
    resourceType: "report",
    resourceId: report._id.toString(),
    patientId: report.patientId.toString()
  });

  await sendStoredFile(res, file, true);
}
