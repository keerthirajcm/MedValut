import { model, Schema, type Types } from "mongoose";
import { baseSchemaOptions } from "./common";

export interface AvailabilityRuleDocument {
  _id: Types.ObjectId;
  doctorId: Types.ObjectId;
  weekday: number;
  startTime: string;
  endTime: string;
  slotMinutes: number;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const availabilityRuleSchema = new Schema<AvailabilityRuleDocument>(
  {
    doctorId: {
      type: Schema.Types.ObjectId,
      ref: "Doctor",
      required: true,
      index: true
    },
    weekday: { type: Number, min: 0, max: 6, required: true },
    startTime: { type: String, required: true },
    endTime: { type: String, required: true },
    slotMinutes: { type: Number, default: 30, min: 5, max: 120 },
    isActive: { type: Boolean, default: true }
  },
  baseSchemaOptions
);

availabilityRuleSchema.index(
  { doctorId: 1, weekday: 1, startTime: 1 },
  { unique: true }
);

export const AvailabilityRuleModel = model<AvailabilityRuleDocument>(
  "AvailabilityRule",
  availabilityRuleSchema
);
