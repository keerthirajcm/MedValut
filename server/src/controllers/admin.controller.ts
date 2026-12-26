import type { Request, Response } from "express";
import { AuditLogModel } from "../models/AuditLog";
import { AppointmentModel } from "../models/Appointment";
import { DoctorModel } from "../models/Doctor";
import { MedicalRecordModel } from "../models/MedicalRecord";
import { MedicalRecordAddendumModel } from "../models/MedicalRecordAddendum";
import { PatientModel } from "../models/Patient";
import { PrescriptionModel } from "../models/Prescription";
import { QrTokenModel } from "../models/QrToken";
import { ReportModel } from "../models/Report";
import { UserModel } from "../models/User";
import { env } from "../config/env";
import { HttpError } from "../utils/httpError";
import { assertObjectId, refId } from "../utils/ids";
import { writeAudit } from "../utils/audit";
import { serializePatient } from "../utils/serializers";
import { assertPatientCardAccess } from "../services/access.service";
import { issueQrToken, revokeQrTokens } from "../services/qr.service";
import { todayDateString } from "../services/slot.service";

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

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
      .populate("doctorId", "fullName specialization doctorId licenseNumber")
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
    .populate("doctorId", "fullName specialization doctorId licenseNumber")
    .exec();

  if (!record) {
    throw new HttpError(404, "Finalized record not found.");
  }

  const [addenda, auditTrail] = await Promise.all([
    MedicalRecordAddendumModel.find({ recordId: record._id })
      .populate("doctorId", "fullName specialization doctorId")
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

export async function overview(
  _req: Request,
  res: Response
): Promise<void> {
  const [
    doctors,
    patients,
    finalizedRecords,
    draftRecords,
    reports,
    prescriptions,
    upcomingAppointments,
    activeQrTokens,
    auditEntries
  ] = await Promise.all([
    UserModel.countDocuments({ role: "doctor", status: "active" }),
    PatientModel.countDocuments({ status: "active" }),
    MedicalRecordModel.countDocuments({ status: "finalized" }),
    MedicalRecordModel.countDocuments({ status: "draft" }),
    ReportModel.countDocuments(),
    PrescriptionModel.countDocuments(),
    AppointmentModel.countDocuments({
      status: "booked",
      date: { $gte: todayDateString() }
    }),
    QrTokenModel.countDocuments({ status: "active" }),
    AuditLogModel.estimatedDocumentCount()
  ]);

  res.status(200).json({
    stats: {
      doctors,
      patients,
      finalizedRecords,
      draftRecords,
      reports,
      prescriptions,
      upcomingAppointments,
      activeQrTokens,
      auditEntries
    }
  });
}

export async function listDoctors(
  req: Request,
  res: Response
): Promise<void> {
  const { page, limit, search, sortBy, sortDir } = req.query as unknown as {
    page: number;
    limit: number;
    search?: string;
    sortBy?: "name" | "doctorId";
    sortDir?: "asc" | "desc";
  };
  const filter = search
    ? {
        $or: [
          { fullName: new RegExp(escapeRegex(search), "i") },
          { specialization: new RegExp(escapeRegex(search), "i") },
          { licenseNumber: new RegExp(escapeRegex(search), "i") },
          { doctorId: new RegExp(escapeRegex(search), "i") }
        ]
      }
    : {};
  const direction: 1 | -1 = sortDir === "desc" ? -1 : 1;
  const sort: Record<string, 1 | -1> =
    sortBy === "doctorId"
      ? { doctorIdSequence: direction, doctorId: direction }
      : { fullName: 1 };

  const [doctors, total] = await Promise.all([
    DoctorModel.find(filter)
      .populate("userId", "name email status createdAt lastLoginAt")
      .sort(sort)
      .skip((page - 1) * limit)
      .limit(limit)
      .exec(),
    DoctorModel.countDocuments(filter)
  ]);

  res.status(200).json({
    doctors: doctors.map((doctor) => {
      const user = doctor.userId as unknown as {
        _id?: unknown;
        name?: string;
        email?: string;
        status?: string;
        createdAt?: Date;
        lastLoginAt?: Date;
      };

      return {
        id: doctor._id.toString(),
        userId: user?._id ? String(user._id) : null,
        doctorId: doctor.doctorId ?? null,
        doctorIdSequence: doctor.doctorIdSequence ?? null,
        fullName: doctor.fullName,
        specialization: doctor.specialization,
        licenseNumber: doctor.licenseNumber,
        phone: doctor.phone ?? null,
        bio: doctor.bio ?? null,
        email: user?.email ?? null,
        accountStatus: user?.status ?? "unknown",
        createdAt: doctor.createdAt.toISOString(),
        lastLoginAt: user?.lastLoginAt?.toISOString() ?? null
      };
    }),
    pagination: { page, limit, total }
  });
}

export async function listPatients(
  req: Request,
  res: Response
): Promise<void> {
  const { page, limit, search } = req.query as unknown as {
    page: number;
    limit: number;
    search?: string;
  };
  const filter = search
    ? {
        $or: [
          { fullName: new RegExp(escapeRegex(search), "i") },
          { patientCode: new RegExp(escapeRegex(search), "i") },
          { phone: new RegExp(escapeRegex(search), "i") }
        ]
      }
    : {};

  const [patients, total] = await Promise.all([
    PatientModel.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .exec(),
    PatientModel.countDocuments(filter)
  ]);

  res.status(200).json({
    patients: patients.map((patient) => ({
      ...serializePatient(patient),
      userId: patient.userId?.toString() ?? null,
      hasAccount: Boolean(patient.userId)
    })),
    pagination: { page, limit, total }
  });
}

export async function listReports(
  req: Request,
  res: Response
): Promise<void> {
  const { page, limit, category } = req.query as unknown as {
    page: number;
    limit: number;
    category?: string;
  };
  const filter: Record<string, unknown> = category ? { category } : {};

  const [reports, total] = await Promise.all([
    ReportModel.find(filter)
      .populate("patientId", "fullName patientCode")
      .populate("doctorId", "fullName specialization doctorId")
      .sort({ uploadedAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .exec(),
    ReportModel.countDocuments(filter)
  ]);

  res.status(200).json({
    reports,
    pagination: { page, limit, total }
  });
}

export async function listQrTokens(
  req: Request,
  res: Response
): Promise<void> {
  const { page, limit, status, search, year, date, dateFrom, dateTo, sort } =
    req.query as unknown as {
      page: number;
      limit: number;
      status: "all" | "active" | "revoked" | "replaced";
      search?: string;
      year?: string;
      date?: string;
      dateFrom?: string;
      dateTo?: string;
      sort: "newest" | "oldest";
    };

  if (dateFrom && dateTo && dateFrom > dateTo) {
    throw new HttpError(400, "The start date must be before the end date.");
  }

  const filter: Record<string, unknown> = {};

  if (status === "active") {
    filter.status = "active";
  } else if (status === "revoked") {
    // Explicitly revoked cards that were not superseded by a rotation.
    filter.status = "revoked";
    filter.rotatedAt = null;
  } else if (status === "replaced") {
    // Cards that were superseded when a newer token was rotated in.
    filter.status = "revoked";
    filter.rotatedAt = { $ne: null };
  }

  if (search) {
    const regex = new RegExp(escapeRegex(search), "i");
    const matches = await PatientModel.find({
      $or: [{ fullName: regex }, { patientCode: regex }]
    })
      .select("_id")
      .limit(500)
      .exec();

    filter.patientId = { $in: matches.map((patient) => patient._id) };
  }

  const issuedAt: Record<string, Date> = {};

  if (date) {
    issuedAt.$gte = new Date(`${date}T00:00:00.000Z`);
    issuedAt.$lte = new Date(`${date}T23:59:59.999Z`);
  } else {
    if (year) {
      issuedAt.$gte = new Date(`${year}-01-01T00:00:00.000Z`);
      issuedAt.$lte = new Date(`${year}-12-31T23:59:59.999Z`);
    }

    if (dateFrom) {
      issuedAt.$gte = new Date(`${dateFrom}T00:00:00.000Z`);
    }

    if (dateTo) {
      issuedAt.$lte = new Date(`${dateTo}T23:59:59.999Z`);
    }
  }

  if (Object.keys(issuedAt).length > 0) {
    filter.issuedAt = issuedAt;
  }

  const sortSpec =
    sort === "oldest"
      ? { issuedAt: 1 as const, _id: 1 as const }
      : { issuedAt: -1 as const, _id: -1 as const };

  const [tokens, total] = await Promise.all([
    QrTokenModel.find(filter)
      .select("-tokenHash")
      .populate("patientId", "fullName patientCode")
      .populate("revokedBy", "name email role")
      .sort(sortSpec)
      .skip((page - 1) * limit)
      .limit(limit)
      .exec(),
    QrTokenModel.countDocuments(filter)
  ]);

  res.status(200).json({
    tokens: tokens.map((token) => ({
      id: token._id.toString(),
      patientId:
        typeof token.patientId === "object" && token.patientId !== null
          ? refId(token.patientId)
          : String(token.patientId),
      patient: token.patientId,
      tokenPrefix: token.tokenPrefix,
      tokenVersion: token.tokenVersion ?? 0,
      status: token.status,
      issuedAt: token.issuedAt.toISOString(),
      rotatedAt: token.rotatedAt?.toISOString() ?? null,
      revokedAt: token.revokedAt?.toISOString() ?? null,
      revokedBy: token.revokedBy ?? null
    })),
    pagination: { page, limit, total }
  });
}

/**
 * Renders the current active QR card for an administrator without rotating it.
 * This is retrieval only: an existing valid token is reused, and a new token is
 * derived on demand only when the patient has no active card. The image is
 * returned for immediate display/download and is never persisted.
 */
export async function getPatientQr(
  req: Request,
  res: Response
): Promise<void> {
  const patientId = assertObjectId(req.params.id);
  const { patient } = await assertPatientCardAccess(
    { id: req.user?.id as string, role: "admin" },
    patientId
  );

  const { qrToken, qrImage } = await issueQrToken(
    patient._id,
    req.user?.id as string,
    { rotate: false }
  );

  await writeAudit(req, {
    action: "qr.view",
    resourceType: "patient",
    resourceId: patient._id.toString(),
    patientId: patient._id.toString(),
    metadata: {
      tokenPrefix: qrToken.tokenPrefix,
      rotated: false,
      scope: "admin"
    }
  });

  res.setHeader("Cache-Control", "no-store, max-age=0");
  res.setHeader("Pragma", "no-cache");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.status(200).json({
    patient: serializePatient(patient),
    qrImage,
    issuedAt: qrToken.issuedAt.toISOString(),
    rotated: false
  });
}

export async function rotatePatientQr(
  req: Request,
  res: Response
): Promise<void> {
  const patientId = assertObjectId(req.params.id);
  const { patient } = await assertPatientCardAccess(
    { id: req.user?.id as string, role: "admin" },
    patientId
  );

  const { qrToken, qrImage } = await issueQrToken(
    patient._id,
    req.user?.id as string,
    { rotate: true }
  );

  await writeAudit(req, {
    action: "qr.rotate",
    resourceType: "patient",
    resourceId: patient._id.toString(),
    patientId: patient._id.toString(),
    metadata: { tokenPrefix: qrToken.tokenPrefix, scope: "admin" }
  });

  res.setHeader("Cache-Control", "no-store, max-age=0");
  res.setHeader("Pragma", "no-cache");
  res.status(200).json({
    qrImage,
    issuedAt: qrToken.issuedAt.toISOString()
  });
}

export async function revokePatientQr(
  req: Request,
  res: Response
): Promise<void> {
  const patientId = assertObjectId(req.params.id);
  const patient = await PatientModel.findById(patientId).exec();

  if (!patient) {
    throw new HttpError(404, "Patient not found.");
  }

  const revoked = await revokeQrTokens(patient._id, req.user?.id as string);

  await writeAudit(req, {
    action: "qr.revoke",
    resourceType: "patient",
    resourceId: patient._id.toString(),
    patientId: patient._id.toString(),
    metadata: { revoked }
  });

  res.status(200).json({ revoked });
}

export async function listAppointments(
  req: Request,
  res: Response
): Promise<void> {
  const {
    page,
    limit,
    status,
    search,
    date,
    month,
    year,
    dateFrom,
    dateTo,
    sort
  } = req.query as unknown as {
    page: number;
    limit: number;
    status: "all" | "booked" | "cancelled" | "completed";
    search?: string;
    date?: string;
    month?: string;
    year?: string;
    dateFrom?: string;
    dateTo?: string;
    sort: "newest" | "oldest";
  };

  if (dateFrom && dateTo && dateFrom > dateTo) {
    throw new HttpError(400, "The start date must be before the end date.");
  }

  const filter: Record<string, unknown> = {};

  if (status !== "all") {
    filter.status = status;
  }

  if (search) {
    const regex = new RegExp(escapeRegex(search), "i");
    const [patients, doctors] = await Promise.all([
      PatientModel.find({
        $or: [{ fullName: regex }, { patientCode: regex }]
      })
        .select("_id")
        .limit(500)
        .exec(),
      DoctorModel.find({ fullName: regex }).select("_id").limit(500).exec()
    ]);

    filter.$or = [
      { patientId: { $in: patients.map((patient) => patient._id) } },
      { doctorId: { $in: doctors.map((doctor) => doctor._id) } }
    ];
  }

  // Appointment dates are stored as YYYY-MM-DD strings, so lexicographic range
  // comparisons are equivalent to chronological comparisons.
  if (date) {
    filter.date = date;
  } else {
    const range: Record<string, string> = {};

    if (month) {
      range.$gte = `${month}-01`;
      range.$lte = `${month}-31`;
    } else if (year) {
      range.$gte = `${year}-01-01`;
      range.$lte = `${year}-12-31`;
    }

    if (dateFrom) {
      range.$gte = dateFrom;
    }

    if (dateTo) {
      range.$lte = dateTo;
    }

    if (Object.keys(range).length > 0) {
      filter.date = range;
    }
  }

  const sortSpec =
    sort === "oldest"
      ? {
          date: 1 as const,
          startTime: 1 as const,
          createdAt: 1 as const,
          _id: 1 as const
        }
      : {
          date: -1 as const,
          startTime: -1 as const,
          createdAt: -1 as const,
          _id: -1 as const
        };

  const [appointments, total] = await Promise.all([
    AppointmentModel.find(filter)
      .populate("patientId", "fullName patientCode")
      .populate("doctorId", "fullName specialization doctorId")
      .sort(sortSpec)
      .skip((page - 1) * limit)
      .limit(limit)
      .exec(),
    AppointmentModel.countDocuments(filter)
  ]);

  res.status(200).json({
    appointments,
    pagination: { page, limit, total }
  });
}

export async function listAuditLogs(
  req: Request,
  res: Response
): Promise<void> {
  const { page, limit, action, resourceType } = req.query as unknown as {
    page: number;
    limit: number;
    action?: string;
    resourceType?: string;
  };
  const filter: Record<string, unknown> = {};

  if (action) {
    filter.action = action;
  }

  if (resourceType) {
    filter.resourceType = resourceType;
  }

  const [entries, total] = await Promise.all([
    AuditLogModel.find(filter)
      .populate("actorId", "name email role")
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .exec(),
    AuditLogModel.countDocuments(filter)
  ]);

  res.status(200).json({
    entries,
    pagination: { page, limit, total }
  });
}

export async function getSettings(
  _req: Request,
  res: Response
): Promise<void> {
  res.status(200).json({
    settings: {
      application: "MedVault",
      sessionHours: env.sessionHours,
      accessGrantMinutes: env.accessGrantMinutes,
      maxUploadMb: env.maxUploadMb,
      qrPolicy: "hybrid",
      qrTokenExpiry: "never",
      secretsExposed: false
    }
  });
}
