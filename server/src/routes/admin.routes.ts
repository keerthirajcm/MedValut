import { Router } from "express";
import {
  getFinalizedRecord,
  getPatientQr,
  getSettings,
  listAppointments,
  listAuditLogs,
  listDoctors,
  listFinalizedRecords,
  listPatients,
  listQrTokens,
  listReports,
  overview,
  revokePatientQr,
  rotatePatientQr
} from "../controllers/admin.controller";
import { authenticate } from "../middleware/auth";
import { requireRole } from "../middleware/rbac";
import { qrCardRateLimiter } from "../middleware/rateLimit";
import { validateQuery } from "../middleware/validate";
import {
  approveDoctorApplicationHandler,
  downloadDoctorApplicationDocument,
  getDoctorApplication,
  listDoctorApplications,
  resendDoctorCredentials,
  reviewDoctorApplication
} from "../controllers/doctorApplication.controller";
import {
  adminAppointmentQuerySchema,
  adminAuditQuerySchema,
  adminDirectoryQuerySchema,
  adminQrQuerySchema,
  adminRecordQuerySchema,
  adminReportQuerySchema
} from "../validators/schemas";

export const adminRouter = Router();

adminRouter.use(authenticate, requireRole("admin"));

adminRouter.get("/overview", overview);
adminRouter.get(
  "/doctors",
  validateQuery(adminDirectoryQuerySchema),
  listDoctors
);
adminRouter.get(
  "/patients",
  validateQuery(adminDirectoryQuerySchema),
  listPatients
);
adminRouter.get(
  "/records",
  validateQuery(adminRecordQuerySchema),
  listFinalizedRecords
);
adminRouter.get("/records/:id", getFinalizedRecord);
adminRouter.get(
  "/reports",
  validateQuery(adminReportQuerySchema),
  listReports
);
adminRouter.get("/qr", validateQuery(adminQrQuerySchema), listQrTokens);
adminRouter.get("/qr/:id/card", qrCardRateLimiter, getPatientQr);
adminRouter.post("/qr/:id/rotate", rotatePatientQr);
adminRouter.post("/qr/:id/revoke", revokePatientQr);
adminRouter.get(
  "/appointments",
  validateQuery(adminAppointmentQuerySchema),
  listAppointments
);
adminRouter.get(
  "/audit-logs",
  validateQuery(adminAuditQuerySchema),
  listAuditLogs
);
adminRouter.get("/doctor-applications", listDoctorApplications);
adminRouter.get("/doctor-applications/:id", getDoctorApplication);
adminRouter.patch("/doctor-applications/:id/review", reviewDoctorApplication);
adminRouter.post("/doctor-applications/:id/approve", approveDoctorApplicationHandler);
adminRouter.post(
  "/doctor-applications/:id/resend-credentials",
  resendDoctorCredentials
);
adminRouter.get(
  "/doctor-applications/:id/documents/:fileId",
  downloadDoctorApplicationDocument
);
adminRouter.get("/settings", getSettings);
