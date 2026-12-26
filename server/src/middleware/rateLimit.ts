import rateLimit from "express-rate-limit";
import { env } from "../config/env";

// Tests create many accounts and logins in one process. Production keeps the
// strict limit; the limit is still enforced in tests, just at a higher ceiling.
const loginLimit = env.nodeEnv === "test" ? 1_000 : 20;
const passkeyLimit = env.nodeEnv === "test" ? 1_000 : 30;

export const loginRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: loginLimit,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: {
    error: {
      status: 429,
      message: "Too many login attempts. Please try again later."
    }
  }
});

export const qrRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 60,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: {
    error: {
      status: 429,
      message: "Too many scan attempts. Please wait a moment."
    }
  }
});

export const qrCardRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 30,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: {
    error: {
      status: 429,
      message: "Too many card requests. Please wait a moment."
    }
  }
});

export const webauthnRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: passkeyLimit,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: {
    error: {
      status: 429,
      message: "Too many passkey attempts. Please try again later."
    }
  }
});

// The second factor of a two-stage login is limited independently from the
// password stage, so neither stage can be brute-forced through the other.
export const passkeyLoginRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: passkeyLimit,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: {
    error: {
      status: 429,
      message: "Too many passkey sign-in attempts. Please try again later."
    }
  }
});

export const uploadRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 40,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: {
    error: {
      status: 429,
      message: "Too many uploads. Please wait a moment."
    }
  }
});
