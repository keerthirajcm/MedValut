import { Router } from "express";
import { downloadReportFile } from "../controllers/report.controller";
import { downloadPrescriptionFile } from "../controllers/prescription.controller";
import { getFile } from "../controllers/file.controller";
import { authenticate } from "../middleware/auth";
import { requireRole } from "../middleware/rbac";
import { validateQuery } from "../middleware/validate";
import { fileQuerySchema, reportFileQuerySchema } from "../validators/schemas";

export const fileRouter = Router();

// Authentication is applied per route. Mounting it with `use` would also
// intercept unrelated paths because this router is mounted at the API root.
fileRouter.get(
  "/files/:id",
  authenticate,
  requireRole("doctor", "patient", "admin"),
  validateQuery(fileQuerySchema),
  getFile
);
fileRouter.get(
  "/reports/:id/file",
  authenticate,
  requireRole("doctor", "patient", "admin"),
  validateQuery(reportFileQuerySchema),
  downloadReportFile
);
fileRouter.get(
  "/prescriptions/:id/file",
  authenticate,
  requireRole("doctor", "patient"),
  downloadPrescriptionFile
);
