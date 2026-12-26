import { model, Schema, type Types } from "mongoose";
import { baseSchemaOptions } from "./common";

export const USER_ROLES = ["doctor", "admin", "patient"] as const;
export type UserRole = (typeof USER_ROLES)[number];

export interface UserDocument {
  _id: Types.ObjectId;
  email: string;
  passwordHash: string;
  name: string;
  role: UserRole;
  status: "active" | "disabled";
  tokenVersion: number;
  lastLoginAt?: Date;
  mustChangePassword?: boolean;
  passwordExpiresAt?: Date;
  approvedAt?: Date;
  approvedBy?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const userSchema = new Schema<UserDocument>(
  {
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true
    },
    passwordHash: { type: String, required: true, select: false },
    name: { type: String, required: true, trim: true },
    role: { type: String, enum: USER_ROLES, required: true },
    status: {
      type: String,
      enum: ["active", "disabled"],
      default: "active"
    },
    tokenVersion: { type: Number, default: 0 },
    lastLoginAt: { type: Date },
    mustChangePassword: { type: Boolean, default: false },
    passwordExpiresAt: { type: Date },
    approvedAt: { type: Date },
    approvedBy: { type: Schema.Types.ObjectId, ref: "User" }
  },
  baseSchemaOptions
);

export const UserModel = model<UserDocument>("User", userSchema);
