import { Router } from "express";
import {
  createAddendum,
  finalizeRecord,
  getRecord,
  getRecordAudit,
  updateRecord,
  verifyRecordIntegrity
} from "../controllers/record.controller";
import { authenticate } from "../middleware/auth";
import { requireRole } from "../middleware/rbac";
import { validateBody } from "../middleware/validate";
import { addendumSchema, recordUpdateSchema } from "../validators/schemas";

export const recordRouter = Router();

recordRouter.use(authenticate);

recordRouter.get(
  "/:id",
  requireRole("doctor", "admin", "patient"),
  getRecord
);
recordRouter.get(
  "/:id/audit",
  requireRole("doctor", "admin", "patient"),
  getRecordAudit
);
recordRouter.get(
  "/:id/verify",
  requireRole("doctor", "admin", "patient"),
  verifyRecordIntegrity
);

recordRouter.patch(
  "/:id",
  requireRole("doctor"),
  validateBody(recordUpdateSchema),
  updateRecord
);
recordRouter.post("/:id/finalize", requireRole("doctor"), finalizeRecord);
recordRouter.post(
  "/:id/addenda",
  requireRole("doctor"),
  validateBody(addendumSchema),
  createAddendum
);
