import type { Request, Response } from "express";
import { FileAssetModel } from "../models/FileAsset";
import { PrescriptionModel } from "../models/Prescription";
import { ReportModel } from "../models/Report";
import { assertObjectId } from "../utils/ids";
import { HttpError } from "../utils/httpError";
import { writeAudit } from "../utils/audit";
import { sendStoredFile } from "../utils/sendFile";
import {
  assertAuthoredResourceAccess,
  assertPatientAccess,
  getPatientByUserId
} from "../services/access.service";

export async function getFile(
  req: Request,
  res: Response
): Promise<void> {
  const fileId = assertObjectId(req.params.id);
  const file = await FileAssetModel.findById(fileId).exec();

  if (!file) {
    throw new HttpError(404, "File not found.");
  }

  if (!file.patientId) {
    throw new HttpError(403, "This file is not available.");
  }

  if (req.user?.role === "patient") {
    const patient = await getPatientByUserId(req.user.id);

    if (file.patientId.toString() !== patient._id.toString()) {
      throw new HttpError(404, "File not found.");
    }
  } else if (req.user?.role === "doctor") {
    if (file.ownerType === "patient_photo") {
      await assertPatientAccess(req.user.id, file.patientId.toString());
    } else if (file.ownerType === "report") {
      const report = await ReportModel.findOne({ fileId: file._id }).exec();

      if (!report) {
        throw new HttpError(404, "File not found.");
      }

      await assertAuthoredResourceAccess(req.user.id, {
        doctorId: report.doctorId,
        patientId: report.patientId,
        label: "report"
      });
    } else {
      const prescription = await PrescriptionModel.findOne({
        fileId: file._id
      }).exec();

      if (!prescription) {
        throw new HttpError(404, "File not found.");
      }

      await assertAuthoredResourceAccess(req.user.id, {
        doctorId: prescription.doctorId,
        patientId: prescription.patientId,
        label: "prescription"
      });
    }
  } else {
    throw new HttpError(403, "This file is not available.");
  }

  await writeAudit(req, {
    action: "file.view",
    resourceType: "file",
    resourceId: file._id.toString(),
    patientId: file.patientId.toString(),
    metadata: { ownerType: file.ownerType }
  });

  await sendStoredFile(res, file, req.query.download === "1");
}
