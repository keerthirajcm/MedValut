import { Types } from "mongoose";
import type { Request, Response } from "express";
import { FileAssetModel } from "../models/FileAsset";
import { PrescriptionModel, type Medicine } from "../models/Prescription";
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

interface PrescriptionBody {
  recordId?: string;
  medicines?: Medicine[];
  notes?: string;
}

export async function listPatientPrescriptions(
  req: Request,
  res: Response
): Promise<void> {
  const patientId = assertObjectId(req.params.id);
  const { doctor, hasGrant } = await assertPatientAccess(
    req.user?.id as string,
    patientId
  );

  const prescriptionFilter = hasGrant
    ? { patientId }
    : { patientId, doctorId: doctor._id };

  const prescriptions = await PrescriptionModel.find(prescriptionFilter)
    .populate("doctorId", "fullName specialization doctorId")
    .sort({ issuedAt: -1 })
    .exec();

  await writeAudit(req, {
    action: "prescription.list",
    resourceType: "prescription",
    patientId,
    metadata: {
      returned: prescriptions.length,
      scope: hasGrant ? "qr_grant_all_prescriptions" : "authored_prescriptions"
    }
  });

  res.status(200).json({ prescriptions });
}

export async function createPrescription(
  req: Request,
  res: Response
): Promise<void> {
  const patientId = assertObjectId(req.params.id);
  const { doctor } = await assertPatientAccess(
    req.user?.id as string,
    patientId
  );
  const body = req.body as PrescriptionBody;

  await assertRecordMatchesPatient(
    body.recordId,
    patientId,
    req.user?.id as string
  );

  const prescription = await PrescriptionModel.create({
    patientId: new Types.ObjectId(patientId),
    doctorId: doctor._id,
    recordId: optionalObjectId(body.recordId),
    type: "manual",
    medicines: body.medicines,
    notes: body.notes,
    issuedAt: new Date()
  });

  await writeAudit(req, {
    action: "prescription.create",
    resourceType: "prescription",
    resourceId: prescription._id.toString(),
    patientId
  });

  res.status(201).json({ prescription });
}

export async function uploadPrescription(
  req: Request,
  res: Response
): Promise<void> {
  const patientId = assertObjectId(req.params.id);
  const { doctor } = await assertPatientAccess(
    req.user?.id as string,
    patientId
  );
  const body = req.body as PrescriptionBody;

  if (!req.file) {
    throw new HttpError(400, "Choose a prescription file to upload.");
  }

  await assertRecordMatchesPatient(
    body.recordId,
    patientId,
    req.user?.id as string
  );

  const fileId = await persistUpload({
    file: req.file,
    ownerType: "prescription",
    patientId,
    uploadedBy: req.user?.id as string,
    subdirectory: "prescriptions"
  });

  const prescription = await PrescriptionModel.create({
    patientId: new Types.ObjectId(patientId),
    doctorId: doctor._id,
    recordId: optionalObjectId(body.recordId),
    type: "upload",
    notes: body.notes,
    fileId,
    issuedAt: new Date()
  });

  await writeAudit(req, {
    action: "prescription.upload",
    resourceType: "prescription",
    resourceId: prescription._id.toString(),
    patientId
  });

  res.status(201).json({ prescription });
}

export async function downloadPrescriptionFile(
  req: Request,
  res: Response
): Promise<void> {
  const prescriptionId = assertObjectId(req.params.id);
  const prescription = await PrescriptionModel.findById(prescriptionId).exec();

  if (!prescription || !prescription.fileId) {
    throw new HttpError(404, "Prescription file not found.");
  }

  if (req.user?.role === "patient") {
    const patient = await getPatientByUserId(req.user.id);

    if (prescription.patientId.toString() !== patient._id.toString()) {
      throw new HttpError(404, "Prescription file not found.");
    }
  } else if (req.user?.role !== "admin") {
    await assertAuthoredResourceAccess(req.user?.id as string, {
      doctorId: prescription.doctorId,
      patientId: prescription.patientId,
      label: "prescription"
    });
  }

  const file = await FileAssetModel.findById(prescription.fileId).exec();

  if (
    !file ||
    file.ownerType !== "prescription" ||
    file.patientId?.toString() !== prescription.patientId.toString()
  ) {
    throw new HttpError(404, "Prescription file not found.");
  }

  await writeAudit(req, {
    action: "prescription.download",
    resourceType: "prescription",
    resourceId: prescription._id.toString(),
    patientId: prescription.patientId.toString()
  });

  await sendStoredFile(res, file, true);
}
