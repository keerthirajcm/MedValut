import type { Request, Response } from "express";
import { AppointmentModel } from "../models/Appointment";
import { AvailabilityExceptionModel } from "../models/AvailabilityException";
import { AvailabilityRuleModel } from "../models/AvailabilityRule";
import { HttpError } from "../utils/httpError";
import { assertObjectId } from "../utils/ids";
import { writeAudit } from "../utils/audit";
import {
  assertPatientAccess,
  getDoctorByUserId
} from "../services/access.service";
import { generateSlots, todayDateString } from "../services/slot.service";

interface RuleInput {
  weekday: number;
  startTime: string;
  endTime: string;
  slotMinutes: number;
  isActive: boolean;
}

interface AppointmentBody {
  patientId: string;
  date: string;
  startTime: string;
  reason?: string;
}

export async function getAvailability(
  req: Request,
  res: Response
): Promise<void> {
  const doctor = await getDoctorByUserId(req.user?.id as string);

  const [rules, exceptions] = await Promise.all([
    AvailabilityRuleModel.find({ doctorId: doctor._id })
      .sort({ weekday: 1, startTime: 1 })
      .exec(),
    AvailabilityExceptionModel.find({
      doctorId: doctor._id,
      date: { $gte: todayDateString() }
    })
      .sort({ date: 1 })
      .exec()
  ]);

  res.status(200).json({ rules, exceptions });
}

export async function replaceAvailabilityRules(
  req: Request,
  res: Response
): Promise<void> {
  const doctor = await getDoctorByUserId(req.user?.id as string);
  const body = req.body as { rules: RuleInput[] };

  await AvailabilityRuleModel.deleteMany({ doctorId: doctor._id }).exec();

  const rules = await AvailabilityRuleModel.insertMany(
    body.rules.map((rule) => ({
      doctorId: doctor._id,
      weekday: rule.weekday,
      startTime: rule.startTime,
      endTime: rule.endTime,
      slotMinutes: rule.slotMinutes,
      isActive: rule.isActive
    }))
  );

  await writeAudit(req, {
    action: "availability.update",
    resourceType: "availability",
    resourceId: doctor._id.toString(),
    metadata: { ruleCount: rules.length }
  });

  res.status(200).json({ rules });
}

export async function createAvailabilityException(
  req: Request,
  res: Response
): Promise<void> {
  const doctor = await getDoctorByUserId(req.user?.id as string);
  const body = req.body as {
    date: string;
    allDay: boolean;
    startTime?: string;
    endTime?: string;
    reason?: string;
  };

  if (body.date < todayDateString()) {
    throw new HttpError(400, "Choose today or a future date.");
  }

  const exception = await AvailabilityExceptionModel.create({
    doctorId: doctor._id,
    date: body.date,
    allDay: body.allDay,
    startTime: body.allDay ? undefined : body.startTime,
    endTime: body.allDay ? undefined : body.endTime,
    reason: body.reason
  });

  await writeAudit(req, {
    action: "availability.exception.create",
    resourceType: "availability",
    resourceId: exception._id.toString(),
    metadata: { date: body.date, allDay: body.allDay }
  });

  res.status(201).json({ exception });
}

export async function deleteAvailabilityException(
  req: Request,
  res: Response
): Promise<void> {
  const doctor = await getDoctorByUserId(req.user?.id as string);
  const exceptionId = assertObjectId(req.params.id);

  const exception = await AvailabilityExceptionModel.findOneAndDelete({
    _id: exceptionId,
    doctorId: doctor._id
  }).exec();

  if (!exception) {
    throw new HttpError(404, "Availability exception not found.");
  }

  await writeAudit(req, {
    action: "availability.exception.delete",
    resourceType: "availability",
    resourceId: exception._id.toString(),
    metadata: { date: exception.date }
  });

  res.status(200).json({ success: true });
}

export async function getSlots(
  req: Request,
  res: Response
): Promise<void> {
  const doctor = await getDoctorByUserId(req.user?.id as string);
  const { date } = req.query as unknown as { date: string };

  const [rules, exceptions, appointments] = await Promise.all([
    AvailabilityRuleModel.find({ doctorId: doctor._id, isActive: true }).exec(),
    AvailabilityExceptionModel.find({ doctorId: doctor._id, date }).exec(),
    AppointmentModel.find({
      doctorId: doctor._id,
      date,
      status: "booked"
    }).exec()
  ]);

  const slots = generateSlots({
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

  res.status(200).json({ date, slots });
}

export async function listAppointments(
  req: Request,
  res: Response
): Promise<void> {
  const doctor = await getDoctorByUserId(req.user?.id as string);

  const appointments = await AppointmentModel.find({ doctorId: doctor._id })
    .populate("patientId", "fullName patientCode")
    .sort({ date: 1, startTime: 1 })
    .limit(300)
    .exec();

  await writeAudit(req, {
    action: "appointment.list",
    resourceType: "appointment",
    metadata: { returned: appointments.length }
  });

  res.status(200).json({ appointments });
}

export async function createAppointment(
  req: Request,
  res: Response
): Promise<void> {
  const doctor = await getDoctorByUserId(req.user?.id as string);
  const body = req.body as AppointmentBody;
  await assertPatientAccess(req.user?.id as string, body.patientId);

  if (body.date < todayDateString()) {
    throw new HttpError(400, "Appointments cannot be booked in the past.");
  }

  const [rules, exceptions, appointments] = await Promise.all([
    AvailabilityRuleModel.find({ doctorId: doctor._id, isActive: true }).exec(),
    AvailabilityExceptionModel.find({
      doctorId: doctor._id,
      date: body.date
    }).exec(),
    AppointmentModel.find({
      doctorId: doctor._id,
      date: body.date,
      status: "booked"
    }).exec()
  ]);

  const slots = generateSlots({
    date: body.date,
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
      patientId: body.patientId,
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
      patientId: body.patientId,
      metadata: { date: body.date, startTime: body.startTime }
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
