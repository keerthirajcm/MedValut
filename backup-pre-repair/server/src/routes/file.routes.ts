import { Router } from "express";
import { downloadReportFile } from "../controllers/report.controller";
import { downloadPrescriptionFile } from "../controllers/prescription.controller";
import { getFile } from "../controllers/file.controller";
import { authenticate } from "../middleware/auth";
import { requireRole } from "../middleware/rbac";
import { validateQuery } from "../middleware/validate";
import { fileQuerySchema } from "../validators/schemas";

export const fileRouter = Router();

fileRouter.use(authenticate);

fileRouter.get(
  "/files/:id",
  requireRole("doctor", "patient"),
  validateQuery(fileQuerySchema),
  getFile
);
fileRouter.get(
  "/reports/:id/file",
  requireRole("doctor", "patient"),
  downloadReportFile
);
fileRouter.get(
  "/prescriptions/:id/file",
  requireRole("doctor", "patient"),
  downloadPrescriptionFile
);
