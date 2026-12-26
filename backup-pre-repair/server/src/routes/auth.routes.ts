import { Router } from "express";
import {
  login,
  logout,
  me,
  registerPatient
} from "../controllers/auth.controller";
import { authenticate } from "../middleware/auth";
import { loginRateLimiter } from "../middleware/rateLimit";
import { validateBody } from "../middleware/validate";
import { loginSchema, patientRegisterSchema } from "../validators/schemas";

export const authRouter = Router();

authRouter.post("/login", loginRateLimiter, validateBody(loginSchema), login);
authRouter.post(
  "/register/patient",
  loginRateLimiter,
  validateBody(patientRegisterSchema),
  registerPatient
);
authRouter.post("/logout", authenticate, logout);
authRouter.get("/me", authenticate, me);
