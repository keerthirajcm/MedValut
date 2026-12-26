import { Router } from "express";
import {
  createAppointment,
  createAvailabilityException,
  deleteAvailabilityException,
  getAvailability,
  getSlots,
  listAppointments,
  replaceAvailabilityRules
} from "../controllers/availability.controller";
import {
  changePassword,
  getProfile,
  overview,
  treatmentHistory,
  updateProfile
} from "../controllers/doctor.controller";
import { authenticate } from "../middleware/auth";
import { requireRole } from "../middleware/rbac";
import { validateBody, validateQuery } from "../middleware/validate";
import {
  appointmentCreateSchema,
  availabilityExceptionSchema,
  availabilityRulesSchema,
  dateQuerySchema,
  doctorProfileUpdateSchema,
  passwordChangeSchema
} from "../validators/schemas";

export const doctorRouter = Router();

doctorRouter.use(authenticate, requireRole("doctor"));

doctorRouter.get("/overview", overview);
doctorRouter.get("/history", treatmentHistory);
doctorRouter.get("/profile", getProfile);
doctorRouter.patch(
  "/profile",
  validateBody(doctorProfileUpdateSchema),
  updateProfile
);
doctorRouter.post(
  "/password",
  validateBody(passwordChangeSchema),
  changePassword
);

doctorRouter.get("/availability", getAvailability);
doctorRouter.put(
  "/availability/rules",
  validateBody(availabilityRulesSchema),
  replaceAvailabilityRules
);
doctorRouter.post(
  "/availability/exceptions",
  validateBody(availabilityExceptionSchema),
  createAvailabilityException
);
doctorRouter.delete(
  "/availability/exceptions/:id",
  deleteAvailabilityException
);

doctorRouter.get("/slots", validateQuery(dateQuerySchema), getSlots);
doctorRouter.get("/appointments", listAppointments);
doctorRouter.post(
  "/appointments",
  validateBody(appointmentCreateSchema),
  createAppointment
);
