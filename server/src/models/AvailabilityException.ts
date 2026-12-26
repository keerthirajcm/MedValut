import { model, Schema, type Types } from "mongoose";
import { baseSchemaOptions } from "./common";

export interface AvailabilityExceptionDocument {
  _id: Types.ObjectId;
  doctorId: Types.ObjectId;
  date: string;
  allDay: boolean;
  startTime?: string;
  endTime?: string;
  reason?: string;
  createdAt: Date;
  updatedAt: Date;
}

const availabilityExceptionSchema =
  new Schema<AvailabilityExceptionDocument>(
    {
      doctorId: {
        type: Schema.Types.ObjectId,
        ref: "Doctor",
        required: true,
        index: true
      },
      date: { type: String, required: true },
      allDay: { type: Boolean, default: true },
      startTime: { type: String },
      endTime: { type: String },
      reason: { type: String, trim: true }
    },
    baseSchemaOptions
  );

availabilityExceptionSchema.index({ doctorId: 1, date: 1 });

export const AvailabilityExceptionModel =
  model<AvailabilityExceptionDocument>(
    "AvailabilityException",
    availabilityExceptionSchema
  );
