import { model, Schema, type Types } from "mongoose";
import { baseSchemaOptions } from "./common";

export const APPOINTMENT_STATUSES = [
  "booked",
  "cancelled",
  "completed"
] as const;

export type AppointmentStatus = (typeof APPOINTMENT_STATUSES)[number];

export interface AppointmentDocument {
  _id: Types.ObjectId;
  doctorId: Types.ObjectId;
  patientId: Types.ObjectId;
  date: string;
  startTime: string;
  endTime: string;
  status: AppointmentStatus;
  reason?: string;
  bookedBy: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const appointmentSchema = new Schema<AppointmentDocument>(
  {
    doctorId: {
      type: Schema.Types.ObjectId,
      ref: "Doctor",
      required: true,
      index: true
    },
    patientId: {
      type: Schema.Types.ObjectId,
      ref: "Patient",
      required: true,
      index: true
    },
    date: { type: String, required: true },
    startTime: { type: String, required: true },
    endTime: { type: String, required: true },
    status: {
      type: String,
      enum: APPOINTMENT_STATUSES,
      default: "booked"
    },
    reason: { type: String, trim: true },
    bookedBy: { type: Schema.Types.ObjectId, ref: "User", required: true }
  },
  baseSchemaOptions
);

appointmentSchema.index(
  { doctorId: 1, date: 1, startTime: 1 },
  {
    unique: true,
    partialFilterExpression: { status: "booked" }
  }
);

export const AppointmentModel = model<AppointmentDocument>(
  "Appointment",
  appointmentSchema
);
