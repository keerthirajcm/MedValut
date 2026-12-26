import { Router } from "express";
import {
  cancelPendingLogin,
  completePreAuthPasswordChange,
  login,
  logout,
  me,
  registerPatient
} from "../controllers/auth.controller";
import { authenticate } from "../middleware/auth";
import { loginRateLimiter } from "../middleware/rateLimit";
import { validateBody } from "../middleware/validate";
import { loginSchema, patientRegisterSchema, preAuthPasswordChangeSchema } from "../validators/schemas";
import { uploadDoctorApplicationFiles } from "../middleware/upload";
import {
  createDoctorApplication,
  getDoctorApplicationStatus,
  resubmitDoctorApplication,
  verifyDoctorApplicationEmail
} from "../controllers/doctorApplication.controller";

export const authRouter = Router();

authRouter.post("/login", loginRateLimiter, validateBody(loginSchema), login);
authRouter.post("/preauth/cancel", cancelPendingLogin);
authRouter.post(
  "/preauth/change-password",
  loginRateLimiter,
  validateBody(preAuthPasswordChangeSchema),
  completePreAuthPasswordChange
);
authRouter.post(
  "/register/patient",
  loginRateLimiter,
  validateBody(patientRegisterSchema),
  registerPatient
);
authRouter.post(
  "/register/doctor",
  loginRateLimiter,
  uploadDoctorApplicationFiles,
  createDoctorApplication
);
authRouter.post(
  "/doctor-applications/:id/resubmit",
  loginRateLimiter,
  uploadDoctorApplicationFiles,
  resubmitDoctorApplication
);
authRouter.post("/doctor-applications/verify-email", verifyDoctorApplicationEmail);
authRouter.get("/doctor-applications/status", getDoctorApplicationStatus);
authRouter.post("/logout", authenticate, logout);
authRouter.get("/me", authenticate, me);
