import { Router } from "express";
import {
  credentials,
  enrollmentOptions,
  enrollmentVerify,
  passkeyOptions,
  passkeyVerify,
  registrationOptions,
  registrationVerify,
  revoke
} from "../controllers/webauthn.controller";
import { authenticate } from "../middleware/auth";
import { requireRole } from "../middleware/rbac";
import {
  passkeyLoginRateLimiter,
  webauthnRateLimiter
} from "../middleware/rateLimit";
import { validateBody } from "../middleware/validate";
import {
  webauthnRegisterVerifySchema,
  webauthnVerifySchema
} from "../validators/schemas";

export const webauthnRouter = Router();

// Second factor of the two-stage staff login. These endpoints require the
// password-verified pre-auth cookie; they never accept an email or role from
// the caller, so a passkey cannot be replayed against another account.
webauthnRouter.post(
  "/passkey/options",
  passkeyLoginRateLimiter,
  passkeyOptions
);
webauthnRouter.post(
  "/passkey/verify",
  passkeyLoginRateLimiter,
  validateBody(webauthnVerifySchema),
  passkeyVerify
);

// Migration enrolment for existing staff accounts that have no passkey yet.
webauthnRouter.post(
  "/enroll/options",
  passkeyLoginRateLimiter,
  enrollmentOptions
);
webauthnRouter.post(
  "/enroll/verify",
  passkeyLoginRateLimiter,
  validateBody(webauthnRegisterVerifySchema),
  enrollmentVerify
);

// Enrolment and credential management require an authenticated staff account.
webauthnRouter.post(
  "/register/options",
  authenticate,
  requireRole("doctor", "admin"),
  webauthnRateLimiter,
  registrationOptions
);
webauthnRouter.post(
  "/register/verify",
  authenticate,
  requireRole("doctor", "admin"),
  webauthnRateLimiter,
  validateBody(webauthnRegisterVerifySchema),
  registrationVerify
);
webauthnRouter.get(
  "/credentials",
  authenticate,
  requireRole("doctor", "admin"),
  credentials
);
webauthnRouter.delete(
  "/credentials/:id",
  authenticate,
  requireRole("doctor", "admin"),
  webauthnRateLimiter,
  revoke
);
