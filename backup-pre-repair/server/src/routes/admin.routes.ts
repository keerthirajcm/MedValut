import { Router } from "express";
import {
  getFinalizedRecord,
  listFinalizedRecords
} from "../controllers/admin.controller";
import { authenticate } from "../middleware/auth";
import { requireRole } from "../middleware/rbac";
import { validateQuery } from "../middleware/validate";
import { adminRecordQuerySchema } from "../validators/schemas";

export const adminRouter = Router();

adminRouter.use(authenticate, requireRole("admin"));

adminRouter.get(
  "/records",
  validateQuery(adminRecordQuerySchema),
  listFinalizedRecords
);
adminRouter.get("/records/:id", getFinalizedRecord);
