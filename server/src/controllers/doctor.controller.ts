import type { Request, Response } from "express";
import { AccessGrantModel } from "../models/AccessGrant";
import { AppointmentModel } from "../models/Appointment";
import { MedicalRecordModel } from "../models/MedicalRecord";
import { ReportModel } from "../models/Report";
import { UserModel } from "../models/User";
import {
  getDoctorByUserId,
  listAccessiblePatients
} from "../services/access.service";
import { todayDateString } from "../services/slot.service";
import { writeAudit } from "../utils/audit";
import { HttpError } from "../utils/httpError";
import { hashPassword, verifyPassword } from "../utils/crypto";
import { serializeDoctor } from "../utils/serializers";
import {
  SESSION_COOKIE,
  sessionCookieOptions,
  signSessionToken
} from "../utils/jwt";

export async function getProfile(
  req: Request,
  res: Response
): Promise<void> {
  const doctor = await getDoctorByUserId(req.user?.id as string);

  await writeAudit(req, {
    action: "doctor.profile.view",
    resourceType: "doctor",
    resourceId: doctor._id.toString()
  });

  res.status(200).json({ doctor: serializeDoctor(doctor) });
}

export async function updateProfile(
  req: Request,
  res: Response
): Promise<void> {
  const doctor = await getDoctorByUserId(req.user?.id as string);
  const body = req.body as {
    fullName?: string;
    specialization?: string;
    phone?: string;
    bio?: string;
  };
  const changedFields: string[] = [];

  for (const field of [
    "fullName",
    "specialization",
    "phone",
    "bio"
  ] as const) {
    if (body[field] !== undefined) {
      (doctor as unknown as Record<string, unknown>)[field] = body[field];
      changedFields.push(field);
    }
  }

  await doctor.save();

  if (body.fullName) {
    await UserModel.updateOne(
      { _id: req.user?.id },
      { $set: { name: body.fullName } }
    ).exec();
  }

  await writeAudit(req, {
    action: "doctor.profile.update",
    resourceType: "doctor",
    resourceId: doctor._id.toString(),
    metadata: { fields: changedFields }
  });

  res.status(200).json({ doctor: serializeDoctor(doctor) });
}

export async function changePassword(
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

export async function overview(
  req: Request,
  res: Response
): Promise<void> {
  const doctor = await getDoctorByUserId(req.user?.id as string);
  const patients = await listAccessiblePatients(doctor);
  const grantPatientIds = await AccessGrantModel.find({
    doctorId: doctor._id,
    expiresAt: { $gt: new Date() },
    revokedAt: null
  }).distinct("patientId");

  const [
    finalizedRecords,
    upcomingAppointments,
    reportCount,
    recentRecords
  ] = await Promise.all([
    MedicalRecordModel.countDocuments({
      doctorId: doctor._id,
      status: "finalized"
    }),
    AppointmentModel.countDocuments({
      doctorId: doctor._id,
      status: "booked",
      date: { $gte: todayDateString() }
    }),
    ReportModel.countDocuments({
      $or: [
        { doctorId: doctor._id },
        { patientId: { $in: grantPatientIds } }
      ]
    }),
    MedicalRecordModel.find({ doctorId: doctor._id })
      .populate("patientId", "fullName patientCode bloodGroup photoFileId")
      .sort({ createdAt: -1 })
      .limit(6)
      .exec()
  ]);

  await writeAudit(req, {
    action: "doctor.overview.view",
    resourceType: "dashboard",
    metadata: {
      accessiblePatients: patients.length,
      finalizedRecords,
      upcomingAppointments,
      reports: reportCount,
      recentRecords: recentRecords.length
    }
  });

  res.status(200).json({
    stats: {
      patients: patients.length,
      finalizedRecords,
      upcomingAppointments,
      reports: reportCount
    },
    recentRecords
  });
}

export async function treatmentHistory(
  req: Request,
  res: Response
): Promise<void> {
  const doctor = await getDoctorByUserId(req.user?.id as string);

  const records = await MedicalRecordModel.find({
    doctorId: doctor._id,
    status: "finalized"
  })
    .populate(
      "patientId",
      "fullName patientCode bloodGroup photoFileId dateOfBirth"
    )
    .sort({ finalizedAt: -1 })
    .limit(300)
    .exec();

  await writeAudit(req, {
    action: "record.list",
    resourceType: "medicalRecord",
    metadata: { scope: "treatment_history", returned: records.length }
  });

  res.status(200).json({ records });
}
