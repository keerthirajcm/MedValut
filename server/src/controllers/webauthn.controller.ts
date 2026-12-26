import type { Request, Response } from "express";
import { DoctorModel } from "../models/Doctor";
import { UserModel } from "../models/User";
import { HttpError } from "../utils/httpError";
import { writeAudit } from "../utils/audit";
import {
  signSessionToken,
  SESSION_COOKIE,
  sessionCookieOptions
} from "../utils/jwt";
import { serializeDoctor, serializeUser } from "../utils/serializers";
import { assertObjectId } from "../utils/ids";
import {
  beginAuthentication,
  beginRegistration,
  finishAuthentication,
  finishRegistration,
  listCredentials,
  revokeCredential,
  serializeWebAuthnCredential
} from "../services/webauthn.service";
import {
  attachPreAuthCookie,
  clearPreAuthCookie,
  consumePreAuthTransaction,
  createPreAuthTransaction,
  requirePreAuth
} from "../services/preAuth.service";

const PASSKEY_ROLES = new Set(["doctor", "admin"]);

/**
 * Resolves the pre-auth cookie and audits a missing, expired, or already-used
 * transaction. Without this wrapper those failures would not name an actor and
 * would be invisible to the audit trail.
 */
async function requirePreAuthWithAudit(
  req: Request,
  purpose: "authentication" | "enrollment",
  stage: string
) {
  try {
    return await requirePreAuth(req, purpose);
  } catch (error) {
    await writeAudit(req, {
      action: "auth.webauthn.login.failed",
      resourceType: "auth",
      metadata: {
        stage: "preauth",
        purpose,
        step: stage,
        reason: error instanceof HttpError ? error.message : "preauth_error"
      }
    });

    throw error;
  }
}

/**
 * Starts passkey enrolment for the signed-in doctor or admin. The ceremony is
 * bound to the authenticated account, so a credential can never be enrolled for
 * a different user. No biometric data is collected, stored, or transmitted: the
 * authenticator keeps the private key and only a public key is stored.
 */
export async function registrationOptions(
  req: Request,
  res: Response
): Promise<void> {
  const user = await UserModel.findById(req.user?.id).exec();

  if (!user || !PASSKEY_ROLES.has(user.role) || user.status !== "active") {
    throw new HttpError(403, "Passkeys are only available to staff accounts.");
  }

  if (user.mustChangePassword) {
    throw new HttpError(403, "A password change is required before continuing.");
  }

  const { options, challengeId } = await beginRegistration(user);

  await writeAudit(req, {
    action: "auth.webauthn.enroll.start",
    resourceType: "auth",
    resourceId: user._id.toString(),
    actorId: user._id.toString(),
    actorRole: user.role
  });

  res.status(200).json({ options, challengeId });
}

export async function registrationVerify(
  req: Request,
  res: Response
): Promise<void> {
  const user = await UserModel.findById(req.user?.id).exec();

  if (!user || !PASSKEY_ROLES.has(user.role) || user.status !== "active") {
    throw new HttpError(403, "Passkeys are only available to staff accounts.");
  }

  if (user.mustChangePassword) {
    throw new HttpError(403, "A password change is required before continuing.");
  }

  try {
    const credential = await finishRegistration(
      user,
      req.body.response,
      req.body.friendlyName
    );

    await writeAudit(req, {
      action: "auth.webauthn.enroll.success",
      resourceType: "auth",
      resourceId: user._id.toString(),
      actorId: user._id.toString(),
      actorRole: user.role,
      metadata: {
        credentialId: credential._id.toString(),
        deviceType: credential.deviceType,
        backedUp: credential.backedUp
      }
    });

    res.status(201).json({
      credential: serializeWebAuthnCredential(credential)
    });
  } catch (error) {
    await writeAudit(req, {
      action: "auth.webauthn.enroll.failed",
      resourceType: "auth",
      resourceId: user._id.toString(),
      actorId: user._id.toString(),
      actorRole: user.role,
      metadata: {
        reason: error instanceof HttpError ? error.message : "verification_error"
      }
    });

    throw error;
  }
}

/**
 * Starts the second factor of a two-stage staff login. The endpoint never reads
 * an email or role from the request: it derives both from the password-verified
 * pre-auth transaction, so a credential cannot be used for a different account.
 */
export async function passkeyOptions(
  req: Request,
  res: Response
): Promise<void> {
  const { transaction, user } = await requirePreAuthWithAudit(
    req,
    "authentication",
    "options"
  );

  if (user.mustChangePassword) {
    throw new HttpError(403, "A password change is required before continuing.");
  }

  try {
    const { options, challengeId } = await beginAuthentication(
      user,
      transaction._id
    );

    await writeAudit(req, {
      action: "auth.webauthn.login.start",
      resourceType: "auth",
      resourceId: user._id.toString(),
      actorId: user._id.toString(),
      actorRole: user.role
    });

    res.status(200).json({ options, challengeId });
  } catch (error) {
    await writeAudit(req, {
      action: "auth.webauthn.login.failed",
      resourceType: "auth",
      resourceId: user._id.toString(),
      actorId: user._id.toString(),
      actorRole: user.role,
      metadata: {
        stage: "options",
        reason: error instanceof HttpError ? error.message : "options_error"
      }
    });

    throw error;
  }
}

/**
 * Completes the second factor and only now issues the full JWT session cookie.
 * The pre-auth transaction is consumed atomically before verification, so a
 * failed or replayed attempt cannot be retried with the same transaction.
 */
export async function passkeyVerify(
  req: Request,
  res: Response
): Promise<void> {
  const { transaction, user } = await requirePreAuthWithAudit(
    req,
    "authentication",
    "verify"
  );

  if (user.mustChangePassword) {
    throw new HttpError(403, "A password change is required before continuing.");
  }
  const consumed = await consumePreAuthTransaction(transaction);

  if (!consumed) {
    clearPreAuthCookie(res);

    await writeAudit(req, {
      action: "auth.webauthn.login.failed",
      resourceType: "auth",
      resourceId: user._id.toString(),
      actorId: user._id.toString(),
      actorRole: user.role,
      metadata: { stage: "verify", reason: "preauth_already_used" }
    });

    throw new HttpError(
      401,
      "This sign-in attempt has already been used. Enter your password again."
    );
  }

  const { challengeId, response } = req.body as {
    challengeId: string;
    response: unknown;
  };

  try {
    const { user: verifiedUser, credential } = await finishAuthentication(
      challengeId,
      response,
      transaction._id
    );

    if (
      !PASSKEY_ROLES.has(verifiedUser.role) ||
      verifiedUser.status !== "active" ||
      verifiedUser._id.toString() !== user._id.toString()
    ) {
      throw new HttpError(401, "Passkey sign-in failed.");
    }

    await UserModel.updateOne(
      { _id: verifiedUser._id },
      { $set: { lastLoginAt: new Date() } }
    ).exec();

    const token = signSessionToken({
      userId: verifiedUser._id.toString(),
      role: verifiedUser.role,
      tokenVersion: verifiedUser.tokenVersion
    });

    clearPreAuthCookie(res);
    res.cookie(SESSION_COOKIE, token, sessionCookieOptions);

    const doctor =
      verifiedUser.role === "doctor"
        ? await DoctorModel.findOne({ userId: verifiedUser._id }).exec()
        : null;

    await writeAudit(req, {
      action: "auth.login.success",
      resourceType: "auth",
      resourceId: verifiedUser._id.toString(),
      actorId: verifiedUser._id.toString(),
      actorRole: verifiedUser.role,
      metadata: {
        factors: ["password", "passkey"],
        credentialId: credential._id.toString(),
        deviceType: credential.deviceType,
        backedUp: credential.backedUp
      }
    });

    res.status(200).json({
      user: serializeUser(verifiedUser),
      doctor: doctor ? serializeDoctor(doctor) : null,
      patient: null
    });
  } catch (error) {
    clearPreAuthCookie(res);

    await writeAudit(req, {
      action: "auth.webauthn.login.failed",
      resourceType: "auth",
      resourceId: user._id.toString(),
      actorId: user._id.toString(),
      actorRole: user.role,
      metadata: {
        stage: "verify",
        reason: error instanceof HttpError ? error.message : "verification_error"
      }
    });

    throw error;
  }
}

/**
 * Migration path for existing staff accounts with no registered passkey. The
 * password stage creates an enrolment-scoped transaction, and only that
 * transaction may start or complete registration. Successful enrolment does not
 * create a session: it issues a fresh pre-auth transaction so the user must
 * still authenticate with the new passkey.
 */
export async function enrollmentOptions(
  req: Request,
  res: Response
): Promise<void> {
  const { transaction, user } = await requirePreAuthWithAudit(
    req,
    "enrollment",
    "enroll_options"
  );

  if (user.mustChangePassword) {
    throw new HttpError(403, "A password change is required before continuing.");
  }

  try {
    const { options, challengeId } = await beginRegistration(
      user,
      transaction._id
    );

    await writeAudit(req, {
      action: "auth.webauthn.enroll.start",
      resourceType: "auth",
      resourceId: user._id.toString(),
      actorId: user._id.toString(),
      actorRole: user.role,
      metadata: { source: "login_migration" }
    });

    res.status(200).json({ options, challengeId });
  } catch (error) {
    await writeAudit(req, {
      action: "auth.webauthn.enroll.failed",
      resourceType: "auth",
      resourceId: user._id.toString(),
      actorId: user._id.toString(),
      actorRole: user.role,
      metadata: {
        source: "login_migration",
        reason: error instanceof HttpError ? error.message : "options_error"
      }
    });

    throw error;
  }
}

export async function enrollmentVerify(
  req: Request,
  res: Response
): Promise<void> {
  const { transaction, user } = await requirePreAuthWithAudit(
    req,
    "enrollment",
    "enroll_verify"
  );

  if (user.mustChangePassword) {
    throw new HttpError(403, "A password change is required before continuing.");
  }

  const consumed = await consumePreAuthTransaction(transaction);

  if (!consumed) {
    clearPreAuthCookie(res);

    await writeAudit(req, {
      action: "auth.webauthn.enroll.failed",
      resourceType: "auth",
      resourceId: user._id.toString(),
      actorId: user._id.toString(),
      actorRole: user.role,
      metadata: {
        source: "login_migration",
        reason: "preauth_already_used"
      }
    });

    throw new HttpError(
      401,
      "This sign-in attempt has already been used. Enter your password again."
    );
  }

  try {
    const credential = await finishRegistration(
      user,
      req.body.response,
      req.body.friendlyName,
      transaction._id
    );

    // Do not issue a session yet. Enrolment is proof that the authenticator can
    // create a credential; the user must still complete authentication with it.
    const { rawToken, transaction: nextTransaction } =
      await createPreAuthTransaction(user, "authentication");

    attachPreAuthCookie(res, rawToken);

    await writeAudit(req, {
      action: "auth.webauthn.enroll.success",
      resourceType: "auth",
      resourceId: user._id.toString(),
      actorId: user._id.toString(),
      actorRole: user.role,
      metadata: {
        source: "login_migration",
        credentialId: credential._id.toString(),
        deviceType: credential.deviceType,
        backedUp: credential.backedUp
      }
    });

    res.status(201).json({
      stage: "passkey_required",
      enrollmentRequired: false,
      role: user.role,
      preAuthExpiresAt: nextTransaction.expiresAt.toISOString(),
      credential: serializeWebAuthnCredential(credential)
    });
  } catch (error) {
    clearPreAuthCookie(res);

    await writeAudit(req, {
      action: "auth.webauthn.enroll.failed",
      resourceType: "auth",
      resourceId: user._id.toString(),
      actorId: user._id.toString(),
      actorRole: user.role,
      metadata: {
        source: "login_migration",
        reason: error instanceof HttpError ? error.message : "verification_error"
      }
    });

    throw error;
  }
}

export async function credentials(
  req: Request,
  res: Response
): Promise<void> {
  const items = await listCredentials(req.user?.id as string);
  res.status(200).json({ credentials: items });
}

export async function revoke(req: Request, res: Response): Promise<void> {
  const credential = await revokeCredential(
    req.user?.id as string,
    assertObjectId(req.params.id)
  );

  await writeAudit(req, {
    action: "auth.webauthn.revoke",
    resourceType: "auth",
    resourceId: credential._id.toString(),
    metadata: { deviceType: credential.deviceType }
  });

  res.status(200).json({ success: true });
}
