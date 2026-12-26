import { Router } from "express";
import {
  getMyProfile,
  getMyRecord,
  listMyPrescriptions,
  listMyRecords,
  listMyReports
} from "../controllers/patientPortal.controller";
import {
  downloadPrescriptionFile
} from "../controllers/prescription.controller";
import { downloadReportFile } from "../controllers/report.controller";
import { getFile } from "../controllers/file.controller";
import { authenticate } from "../middleware/auth";
import { requireRole } from "../middleware/rbac";
import { validateQuery } from "../middleware/validate";
import { fileQuerySchema } from "../validators/schemas";

export const patientPortalRouter = Router();

patientPortalRouter.use(authenticate, requireRole("patient"));

patientPortalRouter.get("/me", getMyProfile);
patientPortalRouter.get("/records", listMyRecords);
patientPortalRouter.get("/records/:id", getMyRecord);
patientPortalRouter.get("/reports", listMyReports);
patientPortalRouter.get("/reports/:id/file", downloadReportFile);
patientPortalRouter.get("/prescriptions", listMyPrescriptions);
patientPortalRouter.get(
  "/prescriptions/:id/file",
  downloadPrescriptionFile
);
patientPortalRouter.get(
  "/files/:id",
  validateQuery(fileQuerySchema),
  getFile
);
