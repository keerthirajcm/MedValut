import type { NextFunction, Request, Response } from "express";
import multer from "multer";
import { env } from "../config/env";
import { HttpError } from "../utils/httpError";

function isDuplicateKeyError(error: unknown): boolean {
  if (!error || typeof error !== "object") {
    return false;
  }

  return (error as { code?: number }).code === 11000;
}

export function errorHandler(
  error: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction
): void {
  if (res.headersSent) {
    res.end();
    return;
  }

  let status = 500;
  let message = "Internal server error";
  let details: unknown;

  if (error instanceof HttpError) {
    status = error.status;
    message = error.message;
    details = error.details;
  } else if (error instanceof multer.MulterError) {
    status = error.code === "LIMIT_FILE_SIZE" ? 413 : 400;
    message =
      error.code === "LIMIT_FILE_SIZE"
        ? `File is too large. The limit is ${env.maxUploadMb} MB.`
        : "The upload could not be processed.";
  } else if (isDuplicateKeyError(error)) {
    status = 409;
    message = "That entry already exists.";
  } else if (error instanceof Error && !env.isProduction) {
    message = error.message;
  }

  if (status >= 500) {
    console.error("[api] Unhandled error:", error);
  }

  res.status(status).json({
    error: {
      status,
      message,
      ...(details ? { details } : {})
    }
  });
}
