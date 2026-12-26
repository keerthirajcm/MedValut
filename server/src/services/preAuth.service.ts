import type { Request, Response } from "express";
import type { HydratedDocument } from "mongoose";
import { env } from "../config/env";
import {
  AuthTransactionModel,
  type AuthTransactionDocument,
  type PreAuthPurpose
} from "../models/AuthTransaction";
import { UserModel, type UserDocument } from "../models/User";
import { WebAuthnChallengeModel } from "../models/WebAuthnChallenge";
import { createOpaqueToken, sha256 } from "../utils/crypto";
import { HttpError } from "../utils/httpError";

const PREAUTH_COOKIE_BASE = env.isProduction
  ? "__Secure-medvault_preauth"
  : "medvault_preauth";

export const PREAUTH_COOKIE = PREAUTH_COOKIE_BASE;

export const preAuthCookieOptions = {
  httpOnly: true,
  sameSite: "strict" as const,
  secure: env.isProduction,
  // The pre-authentication cookie is only useful to the auth and WebAuthn
  // routes. Scoping it to /api keeps it away from the SPA and every other path.
  path: "/api",
  maxAge: env.preAuthTtlSeconds * 1000
};

export interface PreAuthContext {
  transaction: HydratedDocument<AuthTransactionDocument>;
  user: HydratedDocument<UserDocument>;
}

function readRawToken(req: Request): string | null {
  const value = req.cookies?.[PREAUTH_COOKIE] as string | undefined;
  return value?.trim() || null;
}

export function attachPreAuthCookie(res: Response, rawToken: string): void {
  res.cookie(PREAUTH_COOKIE, rawToken, preAuthCookieOptions);
}

export function clearPreAuthCookie(res: Response): void {
  res.clearCookie(PREAUTH_COOKIE, { path: preAuthCookieOptions.path });
}

/**
 * Creates a fresh pre-authentication transaction. The raw token is returned to
 * the caller once so it can be placed in an httpOnly cookie; only its SHA-256
 * hash is persisted.
 *
 * Starting a new password login invalidates any other live transaction for the
 * account, so a partially completed login cannot be resumed from another tab or
 * device with a stolen cookie.
 */
export async function createPreAuthTransaction(
  user: HydratedDocument<UserDocument>,
  purpose: PreAuthPurpose
): Promise<{ rawToken: string; transaction: HydratedDocument<AuthTransactionDocument> }> {
  if (user.role !== "doctor" && user.role !== "admin") {
    throw new HttpError(403, "Passkey authentication is only available to staff.");
  }

  if (user.status !== "active") {
    throw new HttpError(401, "Invalid email or password.");
  }

  const now = new Date();
  const expiresAt = new Date(now.getTime() + env.preAuthTtlSeconds * 1000);
  const rawToken = createOpaqueToken("mva_");

  // Retire any earlier login attempt for this account before creating a new one.
  await AuthTransactionModel.updateMany(
    { userId: user._id, consumedAt: { $exists: false } },
    { $set: { consumedAt: now } }
  ).exec();

  const transaction = await AuthTransactionModel.create({
    userId: user._id,
    role: user.role,
    tokenHash: sha256(rawToken),
    purpose,
    tokenVersion: user.tokenVersion,
    passwordVerifiedAt: now,
    expiresAt
  });

  return { rawToken, transaction };
}

/**
 * Resolves the pre-authentication cookie into a live transaction and its user.
 * This never authorizes application APIs: `authenticate` only accepts the
 * separate session cookie.
 */
export async function requirePreAuth(
  req: Request,
  expectedPurpose?: PreAuthPurpose
): Promise<PreAuthContext> {
  const rawToken = readRawToken(req);

  if (!rawToken) {
    throw new HttpError(401, "Password verification is required.");
  }

  const transaction = await AuthTransactionModel.findOne({
    tokenHash: sha256(rawToken),
    consumedAt: { $exists: false },
    expiresAt: { $gt: new Date() }
  }).exec();

  if (!transaction) {
    throw new HttpError(
      401,
      "This sign-in attempt has expired. Enter your password again."
    );
  }

  const user = await UserModel.findById(transaction.userId).exec();

  if (
    !user ||
    user.status !== "active" ||
    user.role !== transaction.role ||
    user.tokenVersion !== transaction.tokenVersion
  ) {
    throw new HttpError(
      401,
      "This sign-in attempt is no longer valid. Enter your password again."
    );
  }

  if (expectedPurpose && transaction.purpose !== expectedPurpose) {
    if (expectedPurpose === "password_change") {
      throw new HttpError(403, "A password change is required before continuing.");
    }
    if (expectedPurpose === "enrollment") {
      throw new HttpError(
        403,
        "Passkey enrolment is not available for this sign-in attempt."
      );
    }
    throw new HttpError(
      403,
      "Register a passkey before continuing."
    );
  }

  return { transaction, user };
}

/**
 * Atomically consumes a transaction. Returns false if it was already used or
 * expired, which prevents pre-authentication token reuse and parallel
 * verification races.
 */
export async function consumePreAuthTransaction(
  transaction: HydratedDocument<AuthTransactionDocument>
): Promise<boolean> {
  const result = await AuthTransactionModel.findOneAndUpdate(
    {
      _id: transaction._id,
      consumedAt: { $exists: false },
      expiresAt: { $gt: new Date() }
    },
    { $set: { consumedAt: new Date() } }
  ).exec();

  return Boolean(result);
}

/**
 * Cancels the current login attempt and invalidates any challenge bound to it.
 * Used when the user abandons the passkey prompt or chooses another account.
 */
export async function cancelPreAuth(req: Request): Promise<boolean> {
  const rawToken = readRawToken(req);

  if (!rawToken) {
    return false;
  }

  const transaction = await AuthTransactionModel.findOne({
    tokenHash: sha256(rawToken)
  }).exec();

  if (!transaction) {
    return false;
  }

  if (!transaction.consumedAt) {
    transaction.consumedAt = new Date();
    await transaction.save();
  }

  await WebAuthnChallengeModel.deleteMany({
    preAuthId: transaction._id
  }).exec();

  return true;
}

export async function deleteExpiredOrConsumedTransactions(
  userId: string
): Promise<void> {
  await AuthTransactionModel.deleteMany({
    userId,
    $or: [
      { consumedAt: { $exists: true } },
      { expiresAt: { $lte: new Date() } }
    ]
  }).exec();
}
