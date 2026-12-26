import { Types, type HydratedDocument } from "mongoose";
import type { Request, Response } from "express";
import { AuditLogModel } from "../models/AuditLog";
import {
  MedicalRecordModel,
  type Vitals
} from "../models/MedicalRecord";
import {
  MedicalRecordAddendumModel,
  type MedicalRecordAddendumDocument
} from "../models/MedicalRecordAddendum";
import { HttpError } from "../utils/httpError";
import { assertObjectId, refId } from "../utils/ids";
import { writeAudit } from "../utils/audit";
import {
  assertPatientAccess,
  assertRecordAccess,
  getPatientByUserId
} from "../services/access.service";
import { verifyRecordChain } from "../services/chain.service";
import { finalizeRecordAtomically } from "../services/finalization.service";
import { computeAddendumHashV2 } from "../services/record.service";

const MAX_FINALIZE_ATTEMPTS = 5;

function isDuplicateKeyError(error: unknown): boolean {
  return (
    error !== null &&
    typeof error === "object" &&
    "code" in error &&
    (error as { code?: number }).code === 11000
  );
}

interface RecordBody {
  encounterDate?: string;
  chiefComplaint?: string;
  diagnosis?: string;
  notes?: string;
  vitals?: Vitals;
}

export async function listPatientRecords(
  req: Request,
  res: Response
): Promise<void> {
  const patientId = assertObjectId(req.params.id);
  const { doctor, hasGrant } = await assertPatientAccess(
    req.user?.id as string,
    patientId
  );

  // Without a live QR grant, a doctor only sees records they authored. The
  // patient creator does not inherit access to other doctors' records.
  const recordFilter = hasGrant
    ? { patientId }
    : { patientId, doctorId: doctor._id };

  const records = await MedicalRecordModel.find(recordFilter)
    .populate("doctorId", "fullName specialization doctorId")
    .sort({ createdAt: -1 })
    .exec();

  await writeAudit(req, {
    action: "record.list",
    resourceType: "medicalRecord",
    patientId,
    metadata: {
      returned: records.length,
      scope: hasGrant ? "qr_grant_all_records" : "authored_records"
    }
  });

  res.status(200).json({ records });
}

export async function createRecord(
  req: Request,
  res: Response
): Promise<void> {
  const patientId = assertObjectId(req.params.id);
  const { doctor } = await assertPatientAccess(
    req.user?.id as string,
    patientId
  );
  const body = req.body as RecordBody;

  const record = await MedicalRecordModel.create({
    patientId,
    doctorId: doctor._id,
    status: "draft",
    encounterDate: new Date(body.encounterDate as string),
    chiefComplaint: body.chiefComplaint,
    diagnosis: body.diagnosis,
    notes: body.notes,
    vitals: body.vitals
  });

  await writeAudit(req, {
    action: "record.create",
    resourceType: "medicalRecord",
    resourceId: record._id.toString(),
    patientId,
    metadata: { status: "draft" }
  });

  res.status(201).json({ record });
}

export async function getRecord(
  req: Request,
  res: Response
): Promise<void> {
  const recordId = assertObjectId(req.params.id);
  const record = await MedicalRecordModel.findById(recordId)
    .populate("doctorId", "fullName specialization doctorId")
    .populate("patientId", "fullName patientCode bloodGroup photoFileId")
    .exec();

  if (!record) {
    throw new HttpError(404, "Medical record not found.");
  }

  if (req.user?.role === "admin") {
    if (record.status !== "finalized") {
      throw new HttpError(403, "Only finalized records are available to admin.");
    }
  } else if (req.user?.role === "patient") {
    const patient = await getPatientByUserId(req.user.id);

    if (
      refId(record.patientId) !== patient._id.toString() ||
      record.status !== "finalized"
    ) {
      throw new HttpError(404, "Medical record not found.");
    }
  } else {
    await assertRecordAccess(req.user?.id as string, record);
  }

  const addenda = await MedicalRecordAddendumModel.find({
    recordId: record._id
  })
    .populate("doctorId", "fullName specialization doctorId")
    .sort({ createdAt: 1 })
    .exec();

  await writeAudit(req, {
    action: "record.view",
    resourceType: "medicalRecord",
    resourceId: record._id.toString(),
    patientId: refId(record.patientId),
    metadata: { addendaCount: addenda.length }
  });

  res.status(200).json({ record, addenda });
}

export async function updateRecord(
  req: Request,
  res: Response
): Promise<void> {
  const recordId = assertObjectId(req.params.id);
  const record = await MedicalRecordModel.findById(recordId).exec();

  if (!record) {
    throw new HttpError(404, "Medical record not found.");
  }

  const { doctor } = await assertRecordAccess(
    req.user?.id as string,
    record
  );

  if (record.doctorId.toString() !== doctor._id.toString()) {
    throw new HttpError(403, "Only the authoring doctor can edit this record.");
  }

  if (record.status === "finalized") {
    throw new HttpError(409, "Finalized records cannot be modified.");
  }

  const body = req.body as RecordBody;
  const changedFields: string[] = [];

  if (body.encounterDate) {
    record.encounterDate = new Date(body.encounterDate);
    changedFields.push("encounterDate");
  }

  if (body.chiefComplaint !== undefined) {
    record.chiefComplaint = body.chiefComplaint;
    changedFields.push("chiefComplaint");
  }

  if (body.diagnosis !== undefined) {
    record.diagnosis = body.diagnosis;
    changedFields.push("diagnosis");
  }

  if (body.notes !== undefined) {
    record.notes = body.notes;
    changedFields.push("notes");
  }

  if (body.vitals !== undefined) {
    record.vitals = body.vitals;
    changedFields.push("vitals");
  }

  await record.save();

  await writeAudit(req, {
    action: "record.update",
    resourceType: "medicalRecord",
    resourceId: record._id.toString(),
    patientId: record.patientId.toString(),
    metadata: { fields: changedFields }
  });

  res.status(200).json({ record });
}

export async function finalizeRecord(
  req: Request,
  res: Response
): Promise<void> {
  const recordId = assertObjectId(req.params.id);
  const record = await MedicalRecordModel.findById(recordId).exec();

  if (!record) {
    throw new HttpError(404, "Medical record not found.");
  }

  const { doctor } = await assertRecordAccess(
    req.user?.id as string,
    record
  );

  if (record.doctorId.toString() !== doctor._id.toString()) {
    throw new HttpError(403, "Only the authoring doctor can finalize this record.");
  }

  if (record.status === "finalized") {
    throw new HttpError(409, "This record is already finalized.");
  }

  const finalizedRecord = await finalizeRecordAtomically(
    record,
    new Types.ObjectId(req.user?.id)
  );

  await writeAudit(req, {
    action: "record.finalize",
    resourceType: "medicalRecord",
    resourceId: record._id.toString(),
    patientId: record.patientId.toString(),
    metadata: {
      recordHash: finalizedRecord.recordHash,
      chainSequence: finalizedRecord.chainSequence
    }
  });

  res.status(200).json({ record: finalizedRecord });
}

export async function createAddendum(
  req: Request,
  res: Response
): Promise<void> {
  const recordId = assertObjectId(req.params.id);
  const record = await MedicalRecordModel.findById(recordId).exec();

  if (!record) {
    throw new HttpError(404, "Medical record not found.");
  }

  const { doctor } = await assertRecordAccess(
    req.user?.id as string,
    record
  );

  if (record.status !== "finalized" || !record.recordHash) {
    throw new HttpError(409, "Addenda can only be added to finalized records.");
  }

  const body = req.body as { reason: string; content: string };
  let addendum: HydratedDocument<MedicalRecordAddendumDocument> | null = null;

  for (let attempt = 0; attempt < MAX_FINALIZE_ATTEMPTS; attempt += 1) {
    const previous = await MedicalRecordAddendumModel.findOne({
      recordId: record._id
    })
      .select("addendumHash recordHash chainSequence")
      .sort({ chainSequence: -1, createdAt: -1, _id: -1 })
      .exec();

    const addendumCount = previous?.chainSequence
      ? undefined
      : await MedicalRecordAddendumModel.countDocuments({
          recordId: record._id
        }).exec();

    const chainSequence =
      (previous?.chainSequence ?? addendumCount ?? 0) + 1;
    const prevAddendumHash = previous
      ? (previous.addendumHash ?? previous.recordHash)
      : undefined;
    const addendumHash = computeAddendumHashV2({
      recordHash: record.recordHash,
      reason: body.reason,
      content: body.content,
      prevAddendumHash
    });

    try {
      addendum = await MedicalRecordAddendumModel.create({
        recordId: record._id,
        patientId: record.patientId,
        doctorId: doctor._id,
        reason: body.reason,
        content: body.content,
        recordHash: record.recordHash,
        addendumHash,
        prevAddendumHash,
        chainSequence,
        hashVersion: 2
      });

      await writeAudit(req, {
        action: "record.addendum",
        resourceType: "medicalRecord",
        resourceId: record._id.toString(),
        patientId: record.patientId.toString(),
        metadata: {
          addendumId: addendum._id.toString(),
          addendumHash,
          chainSequence
        }
      });

      break;
    } catch (error) {
      if (isDuplicateKeyError(error) && attempt < MAX_FINALIZE_ATTEMPTS - 1) {
        continue;
      }

      if (isDuplicateKeyError(error)) {
        throw new HttpError(
          409,
          "Another addendum was created at the same time. Please retry."
        );
      }

      throw error;
    }
  }

  if (!addendum) {
    throw new HttpError(
      409,
      "Another addendum was created at the same time. Please retry."
    );
  }

  res.status(201).json({ addendum });
}

export async function getRecordAudit(
  req: Request,
  res: Response
): Promise<void> {
  const recordId = assertObjectId(req.params.id);
  const record = await MedicalRecordModel.findById(recordId).exec();

  if (!record) {
    throw new HttpError(404, "Medical record not found.");
  }

  if (req.user?.role === "admin") {
    if (record.status !== "finalized") {
      throw new HttpError(403, "Only finalized records are available to admin.");
    }
  } else if (req.user?.role === "patient") {
    const patient = await getPatientByUserId(req.user.id);

    if (
      record.patientId.toString() !== patient._id.toString() ||
      record.status !== "finalized"
    ) {
      throw new HttpError(404, "Medical record not found.");
    }
  } else {
    await assertRecordAccess(req.user?.id as string, record);
  }

  const entries = await AuditLogModel.find({
    $or: [
      { resourceType: "medicalRecord", resourceId: record._id },
      { resourceType: "medicalRecord", patientId: record.patientId }
    ]
  })
    .populate("actorId", "name email role")
    .sort({ createdAt: 1 })
    .exec();

  await writeAudit(req, {
    action: "record.audit.view",
    resourceType: "medicalRecord",
    resourceId: record._id.toString(),
    patientId: record.patientId.toString(),
    metadata: { returned: entries.length }
  });

  res.status(200).json({ entries });
}

export async function verifyRecordIntegrity(
  req: Request,
  res: Response
): Promise<void> {
  const recordId = assertObjectId(req.params.id);
  const target = await MedicalRecordModel.findById(recordId).exec();

  if (!target) {
    throw new HttpError(404, "Medical record not found.");
  }

  if (target.status !== "finalized") {
    throw new HttpError(409, "Only finalized records can be verified.");
  }

  if (req.user?.role === "admin") {
    // Admins may verify any finalized record.
  } else if (req.user?.role === "patient") {
    const patient = await getPatientByUserId(req.user.id);

    if (target.patientId.toString() !== patient._id.toString()) {
      throw new HttpError(404, "Medical record not found.");
    }
  } else {
    await assertRecordAccess(req.user?.id as string, target);
  }

  const verification = await verifyRecordChain(target);

  await writeAudit(req, {
    action: "record.verify",
    resourceType: "medicalRecord",
    resourceId: target._id.toString(),
    patientId: target.patientId.toString(),
    metadata: { valid: verification.valid }
  });

  res.status(200).json(verification);
}
