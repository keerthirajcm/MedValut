import { model, Schema, type Types } from "mongoose";
import { addAppendOnlyGuards } from "./appendOnly";
import { baseSchemaOptions } from "./common";

export interface AuditLogDocument {
  _id: Types.ObjectId;
  actorId?: Types.ObjectId;
  actorRole?: string;
  action: string;
  resourceType: string;
  resourceId?: Types.ObjectId;
  patientId?: Types.ObjectId;
  ip?: string;
  userAgent?: string;
  metadata?: Record<string, unknown>;
  createdAt: Date;
  updatedAt: Date;
}

const auditLogSchema = new Schema<AuditLogDocument>(
  {
    actorId: { type: Schema.Types.ObjectId, ref: "User" },
    actorRole: { type: String },
    action: { type: String, required: true, index: true },
    resourceType: { type: String, required: true },
    resourceId: { type: Schema.Types.ObjectId },
    patientId: { type: Schema.Types.ObjectId, ref: "Patient" },
    ip: { type: String },
    userAgent: { type: String },
    metadata: { type: Schema.Types.Mixed }
  },
  baseSchemaOptions
);

auditLogSchema.index({ resourceType: 1, resourceId: 1, createdAt: -1 });
auditLogSchema.index({ patientId: 1, createdAt: -1 });
auditLogSchema.index({ actorId: 1, createdAt: -1 });

auditLogSchema.pre("save", async function () {
  if (!this.isNew) {
    throw new Error("Audit logs are append-only.");
  }
});

addAppendOnlyGuards(auditLogSchema, "Audit logs are append-only.");

export const AuditLogModel = model<AuditLogDocument>(
  "AuditLog",
  auditLogSchema
);
