import { Router } from "express";
import {
  changeMyPassword,
  getMyCard,
  getMyProfile,
  getMyRecord,
  listMyPrescriptions,
  listMyRecords,
  listMyReports,
  updateMyProfile
} from "../controllers/patientPortal.controller";
import {
  bookAppointment,
  cancelMyAppointment,
  getDoctorSlots,
  listDoctors,
  listMyAppointments
} from "../controllers/patientAppointment.controller";
import {
  downloadPrescriptionFile
} from "../controllers/prescription.controller";
import { downloadReportFile } from "../controllers/report.controller";
import { getFile } from "../controllers/file.controller";
import { authenticate } from "../middleware/auth";
import { requireRole } from "../middleware/rbac";
import { qrCardRateLimiter, uploadRateLimiter } from "../middleware/rateLimit";
import { uploadPhoto } from "../middleware/upload";
import { validateBody, validateQuery } from "../middleware/validate";
import { reportFileQuerySchema } from "../validators/schemas";
import {
  dateQuerySchema,
  fileQuerySchema,
  patientAppointmentCreateSchema,
  patientSelfUpdateSchema,
  passwordChangeSchema
} from "../validators/schemas";

export const patientPortalRouter = Router();

patientPortalRouter.use(authenticate, requireRole("patient"));

patientPortalRouter.get("/me", getMyProfile);
patientPortalRouter.patch(
  "/me",
  uploadRateLimiter,
  uploadPhoto,
  validateBody(patientSelfUpdateSchema),
  updateMyProfile
);
patientPortalRouter.post(
  "/me/password",
  validateBody(passwordChangeSchema),
  changeMyPassword
);
patientPortalRouter.get("/me/card", qrCardRateLimiter, getMyCard);
patientPortalRouter.get("/doctors", listDoctors);
patientPortalRouter.get(
  "/doctors/:id/slots",
  validateQuery(dateQuerySchema),
  getDoctorSlots
);
patientPortalRouter.get("/appointments", listMyAppointments);
patientPortalRouter.post(
  "/appointments",
  validateBody(patientAppointmentCreateSchema),
  bookAppointment
);
patientPortalRouter.post(
  "/appointments/:id/cancel",
  cancelMyAppointment
);
patientPortalRouter.get("/records", listMyRecords);
patientPortalRouter.get("/records/:id", getMyRecord);
patientPortalRouter.get("/reports", listMyReports);
patientPortalRouter.get(
  "/reports/:id/file",
  validateQuery(reportFileQuerySchema),
  downloadReportFile
);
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
