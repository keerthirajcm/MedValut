import { Router } from "express";
import {
  createPatient,
  getPatient,
  getPatientCard,
  listPatients,
  lookupPatient,
  rotatePatientQr,
  updatePatient
} from "../controllers/patient.controller";
import { accessStatus, verifyQr } from "../controllers/qr.controller";
import {
  createRecord,
  listPatientRecords
} from "../controllers/record.controller";
import {
  listPatientReports,
  uploadReport
} from "../controllers/report.controller";
import {
  createPrescription,
  listPatientPrescriptions,
  uploadPrescription
} from "../controllers/prescription.controller";
import { authenticate } from "../middleware/auth";
import { requireRole } from "../middleware/rbac";
import {
  qrCardRateLimiter,
  qrRateLimiter,
  uploadRateLimiter
} from "../middleware/rateLimit";
import { uploadFile, uploadPhoto } from "../middleware/upload";
import { validateBody, validateQuery } from "../middleware/validate";
import {
  patientCreateSchema,
  patientLookupSchema,
  patientSearchSchema,
  patientUpdateSchema,
  prescriptionCreateSchema,
  prescriptionUploadSchema,
  qrVerifySchema,
  recordCreateSchema,
  reportUploadSchema
} from "../validators/schemas";

export const patientCardRouter = Router();

patientCardRouter.use(authenticate, requireRole("doctor", "admin"));

patientCardRouter.get("/:id/card", qrCardRateLimiter, getPatientCard);
patientCardRouter.post("/:id/qr/rotate", qrCardRateLimiter, rotatePatientQr);

export const patientRouter = Router();

patientRouter.use(authenticate, requireRole("doctor"));

patientRouter.get("/", validateQuery(patientSearchSchema), listPatients);
patientRouter.get(
  "/lookup",
  validateQuery(patientLookupSchema),
  lookupPatient
);
patientRouter.post(
  "/",
  uploadRateLimiter,
  uploadPhoto,
  validateBody(patientCreateSchema),
  createPatient
);

patientRouter.get("/:id", getPatient);
patientRouter.patch(
  "/:id",
  uploadRateLimiter,
  uploadPhoto,
  validateBody(patientUpdateSchema),
  updatePatient
);
patientRouter.get("/:id/access", accessStatus);

patientRouter.get("/:id/records", listPatientRecords);
patientRouter.post(
  "/:id/records",
  validateBody(recordCreateSchema),
  createRecord
);

patientRouter.get("/:id/reports", listPatientReports);
patientRouter.post(
  "/:id/reports",
  uploadRateLimiter,
  uploadFile,
  validateBody(reportUploadSchema),
  uploadReport
);

patientRouter.get("/:id/prescriptions", listPatientPrescriptions);
patientRouter.post(
  "/:id/prescriptions",
  validateBody(prescriptionCreateSchema),
  createPrescription
);
patientRouter.post(
  "/:id/prescriptions/upload",
  uploadRateLimiter,
  uploadFile,
  validateBody(prescriptionUploadSchema),
  uploadPrescription
);

export const qrRouter = Router();

qrRouter.post(
  "/verify",
  authenticate,
  requireRole("doctor"),
  qrRateLimiter,
  validateBody(qrVerifySchema),
  verifyQr
);
