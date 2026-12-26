import type { Request, Response } from "express";
import { AccessGrantModel } from "../models/AccessGrant";
import { AppointmentModel } from "../models/Appointment";
import { MedicalRecordModel } from "../models/MedicalRecord";
import { ReportModel } from "../models/Report";
import {
  getDoctorByUserId,
  listAccessiblePatients
} from "../services/access.service";
import { todayDateString } from "../services/slot.service";
import { writeAudit } from "../utils/audit";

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
