import type { Request } from "express";
import { AuditLogModel } from "../models/AuditLog";

interface AuditInput {
  action: string;
  resourceType: string;
  resourceId?: string;
  patientId?: string;
  actorId?: string;
  actorRole?: string;
  metadata?: Record<string, unknown>;
}

export async function writeAudit(
  req: Request,
  input: AuditInput
): Promise<void> {
  try {
    await AuditLogModel.create({
      actorId: input.actorId ?? req.user?.id,
      actorRole: input.actorRole ?? req.user?.role,
      action: input.action,
      resourceType: input.resourceType,
      resourceId: input.resourceId,
      patientId: input.patientId,
      ip: req.ip,
      userAgent: req.get("user-agent"),
      metadata: input.metadata
    });
  } catch (error) {
    console.error("[audit] Failed to write audit entry:", error);
  }
}
