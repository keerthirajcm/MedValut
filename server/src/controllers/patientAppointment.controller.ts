import { Types } from "mongoose";
import type { Request, Response } from "express";
import { AppointmentModel } from "../models/Appointment";
import { AvailabilityExceptionModel } from "../models/AvailabilityException";
import { AvailabilityRuleModel } from "../models/AvailabilityRule";
import { DoctorModel } from "../models/Doctor";
import { HttpError } from "../utils/httpError";
import { assertObjectId } from "../utils/ids";
import { writeAudit } from "../utils/audit";
import { getPatientByUserId } from "../services/access.service";
import { generateSlots, todayDateString } from "../services/slot.service";

export async function listDoctors(
  _req: Request,
  res: Response
): Promise<void> {
  const doctors = await DoctorModel.find()
    .populate("userId", "name email status")
    .sort({ fullName: 1 })
    .limit(200)
    .exec();

  res.status(200).json({
    doctors: doctors
      .filter((doctor) => {
        const user = doctor.userId as unknown as {
          status?: string;
        };
        return !user || !user.status || user.status === "active";
      })
      .map((doctor) => ({
        id: doctor._id.toString(),
        fullName: doctor.fullName,
        specialization: doctor.specialization,
        phone: doctor.phone ?? null,
        bio: doctor.bio ?? null
      }))
  });
}

async function buildSlots(doctorId: Types.ObjectId, date: string) {
  const [rules, exceptions, appointments] = await Promise.all([
    AvailabilityRuleModel.find({ doctorId, isActive: true }).exec(),
    AvailabilityExceptionModel.find({ doctorId, date }).exec(),
    AppointmentModel.find({ doctorId, date, status: "booked" }).exec()
  ]);

  return generateSlots({
    date,
    rules: rules.map((rule) => ({
      weekday: rule.weekday,
      startTime: rule.startTime,
      endTime: rule.endTime,
      slotMinutes: rule.slotMinutes,
      isActive: rule.isActive
    })),
    exceptions: exceptions.map((exception) => ({
      allDay: exception.allDay,
      startTime: exception.startTime,
      endTime: exception.endTime
    })),
    appointments: appointments.map((appointment) => ({
      startTime: appointment.startTime
    }))
  });
}

export async function getDoctorSlots(
  req: Request,
  res: Response
): Promise<void> {
  const doctorId = assertObjectId(req.params.id);
  const { date } = req.query as unknown as { date: string };

  const doctor = await DoctorModel.findById(doctorId).exec();

  if (!doctor) {
    throw new HttpError(404, "Doctor not found.");
  }

  const slots = await buildSlots(doctor._id, date);

  res.status(200).json({
    date,
    doctor: {
      id: doctor._id.toString(),
      fullName: doctor.fullName,
      specialization: doctor.specialization
    },
    slots
  });
}

export async function listMyAppointments(
  req: Request,
  res: Response
): Promise<void> {
  const patient = await getPatientByUserId(req.user?.id as string);

  const appointments = await AppointmentModel.find({
    patientId: patient._id
  })
    .populate("doctorId", "fullName specialization doctorId phone")
    .sort({ date: 1, startTime: 1 })
    .limit(300)
    .exec();

  await writeAudit(req, {
    action: "appointment.list",
    resourceType: "appointment",
    patientId: patient._id.toString(),
    metadata: { scope: "patient_self", returned: appointments.length }
  });

  res.status(200).json({ appointments });
}

export async function bookAppointment(
  req: Request,
  res: Response
): Promise<void> {
  const patient = await getPatientByUserId(req.user?.id as string);
  const body = req.body as {
    doctorId: string;
    date: string;
    startTime: string;
    reason?: string;
  };

  if (body.date < todayDateString()) {
    throw new HttpError(400, "Appointments cannot be booked in the past.");
  }

  const doctor = await DoctorModel.findById(body.doctorId).exec();

  if (!doctor) {
    throw new HttpError(404, "Doctor not found.");
  }

  const slots = await buildSlots(doctor._id, body.date);
  const slot = slots.find((item) => item.startTime === body.startTime);

  if (!slot) {
    throw new HttpError(
      409,
      "That time is not available. Choose another slot."
    );
  }

  try {
    const appointment = await AppointmentModel.create({
      doctorId: doctor._id,
      patientId: patient._id,
      date: body.date,
      startTime: slot.startTime,
      endTime: slot.endTime,
      status: "booked",
      reason: body.reason,
      bookedBy: req.user?.id
    });

    await writeAudit(req, {
      action: "appointment.create",
      resourceType: "appointment",
      resourceId: appointment._id.toString(),
      patientId: patient._id.toString(),
      metadata: {
        date: body.date,
        startTime: body.startTime,
        scope: "patient_self"
      }
    });

    res.status(201).json({ appointment });
  } catch (error) {
    if (
      error &&
      typeof error === "object" &&
      "code" in error &&
      (error as { code?: number }).code === 11000
    ) {
      throw new HttpError(409, "That slot was just booked. Choose another.");
    }

    throw error;
  }
}

export async function cancelMyAppointment(
  req: Request,
  res: Response
): Promise<void> {
  const patient = await getPatientByUserId(req.user?.id as string);
  const appointmentId = assertObjectId(req.params.id);

  const appointment = await AppointmentModel.findOne({
    _id: appointmentId,
    patientId: patient._id
  }).exec();

  if (!appointment) {
    throw new HttpError(404, "Appointment not found.");
  }

  if (appointment.status !== "booked") {
    throw new HttpError(409, "Only a booked appointment can be cancelled.");
  }

  if (appointment.date < todayDateString()) {
    throw new HttpError(409, "Past appointments cannot be cancelled.");
  }

  appointment.status = "cancelled";
  await appointment.save();

  await writeAudit(req, {
    action: "appointment.cancel",
    resourceType: "appointment",
    resourceId: appointment._id.toString(),
    patientId: patient._id.toString(),
    metadata: {
      date: appointment.date,
      startTime: appointment.startTime,
      scope: "patient_self"
    }
  });

  res.status(200).json({ appointment });
}
