import rateLimit from "express-rate-limit";

export const loginRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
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
