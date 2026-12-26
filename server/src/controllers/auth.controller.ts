import type { Request, Response } from "express";
import { DoctorModel } from "../models/Doctor";
import { PatientModel, type PatientDocument } from "../models/Patient";
import { UserModel } from "../models/User";
import { HttpError } from "../utils/httpError";
import { signSessionToken, SESSION_COOKIE, sessionCookieOptions } from "../utils/jwt";
import { verifyPassword } from "../utils/crypto";
import { writeAudit } from "../utils/audit";
import {
  serializeDoctor,
  serializePatient,
  serializeUser
} from "../utils/serializers";
import { registerPatientAccount } from "../services/patientAccount.service";
import { reconcilePatientIdentity } from "../services/patientIdentity.service";
import {
  attachPreAuthCookie,
  cancelPreAuth,
  clearPreAuthCookie,
  createPreAuthTransaction,
  consumePreAuthTransaction,
  requirePreAuth
} from "../services/preAuth.service";
import { hashPassword } from "../utils/crypto";
import { countActiveCredentials } from "../services/webauthn.service";

interface LoginBody {
  identifier: string;
  email?: string;
  password: string;
  role: "doctor" | "admin" | "patient";
}

interface RegisterPatientBody {
  fullName: string;
  email: string;
  mobile: string;
  password: string;
  confirmPassword: string;
}

async function loadPatientProfile(
  userId: string
): Promise<PatientDocument | null> {
  return PatientModel.findOne({ userId }).exec();
}

// A valid bcrypt hash with no known plaintext. Unknown accounts are compared
// against it so login failures take a similar amount of time.
const DUMMY_PASSWORD_HASH =
  "$2b$12$bTQNm9F38iH9n5DjMDsdQu9JswvRujGbXho2CiNNbdtoQmEdr.gFe";

function normalizeIdentifier(value: string): string {
  return value.trim();
}

async function findStaffUser(identifier: string, role: "doctor" | "admin") {
  const normalized = normalizeIdentifier(identifier);
  const byEmail = normalized.toLowerCase();
  const userByEmail = await UserModel.findOne({ email: byEmail, role })
    .select("+passwordHash")
    .exec();
  if (userByEmail) return userByEmail;

  if (role === "doctor") {
    const doctor = await DoctorModel.findOne({ doctorId: normalized.toUpperCase() })
      .populate({ path: "userId", select: "+passwordHash" })
      .exec();
    const linked = doctor?.userId as unknown as (import("mongoose").HydratedDocument<any> | null);
    if (linked && (linked as any).role === "doctor") {
      return linked as any;
    }
  }

  return null;
}

export async function login(req: Request, res: Response): Promise<void> {
  const { identifier, email, password, role } = req.body as LoginBody;
  const loginIdentifier = normalizeIdentifier(identifier || email || "");

  const user = role === "patient"
    ? await UserModel.findOne({ email: loginIdentifier.toLowerCase() })
        .select("+passwordHash")
        .exec()
    : await findStaffUser(loginIdentifier, role);

  const passwordMatches = await verifyPassword(
    password,
    user?.passwordHash ?? DUMMY_PASSWORD_HASH
  );

  if (!user || user.role !== role || user.status !== "active") {
    await writeAudit(req, {
      action: "auth.login.failed",
      resourceType: "auth",
      actorRole: role,
      metadata: { identifier: loginIdentifier, reason: "unknown_account_or_role" }
    });
    throw new HttpError(401, "Invalid credentials.");
  }

  if (!passwordMatches) {
    await writeAudit(req, {
      action: "auth.login.failed",
      resourceType: "auth",
      actorId: user._id.toString(),
      actorRole: user.role,
      metadata: { reason: "invalid_password" }
    });
    throw new HttpError(401, "Invalid credentials.");
  }

  if (user.role === "doctor" && user.mustChangePassword && user.passwordExpiresAt && user.passwordExpiresAt.getTime() < Date.now()) {
    await writeAudit(req, {
      action: "auth.login.failed",
      resourceType: "auth",
      actorId: user._id.toString(),
      actorRole: user.role,
      metadata: { reason: "temporary_password_expired" }
    });
    throw new HttpError(401, "Your temporary password has expired. Contact the administrator to reissue credentials.");
  }

  const patient =
    user.role === "patient"
      ? await (async () => {
          // Repair a split identity before the session is issued so the
          // portal reads the same clinical profile the doctor uploaded to.
          try {
            await reconcilePatientIdentity(user._id.toString(), {
              actorRole: "patient"
            });
          } catch (error) {
            console.error("[patient-identity] Login reconciliation failed:", error);
          }

          return loadPatientProfile(user._id.toString());
        })()
      : null;

  if (
    user.role === "patient" &&
    (!patient || patient.status !== "active")
  ) {
    await writeAudit(req, {
      action: "auth.login.failed",
      resourceType: "auth",
      actorId: user._id.toString(),
      actorRole: user.role,
      metadata: { reason: "missing_patient_profile" }
    });
    throw new HttpError(401, "Invalid email or password.");
  }

  if (user.role !== "patient") {
    // Doctor and admin accounts must complete a WebAuthn ceremony. Password
    // verification only creates a short-lived, restricted pre-auth transaction;
    // no session cookie is issued here.
    const activePasskeys = await countActiveCredentials(user._id.toString());
    const purpose = user.mustChangePassword
      ? "password_change"
      : activePasskeys > 0
        ? "authentication"
        : "enrollment";
    const { rawToken, transaction } = await createPreAuthTransaction(user, purpose as any);

    // Clear any previous session so a stale cookie cannot mask a half-finished
    // login. The only cookie set here is the restricted pre-auth transaction.
    res.clearCookie(SESSION_COOKIE, { path: "/" });
    attachPreAuthCookie(res, rawToken);

    const nextStep = purpose === "password_change"
      ? "password_change"
      : activePasskeys > 0
        ? "passkey"
        : "passkey_enrollment";

    await writeAudit(req, {
      action: "auth.login.password_verified",
      resourceType: "auth",
      resourceId: user._id.toString(),
      actorId: user._id.toString(),
      actorRole: user.role,
      metadata: {
        nextStep,
        preAuthExpiresAt: transaction.expiresAt.toISOString()
      }
    });

    res.status(200).json({
      stage: purpose === "password_change" ? "password_change_required" : "passkey_required",
      enrollmentRequired: activePasskeys === 0,
      passwordChangeRequired: purpose === "password_change",
      role: user.role,
      preAuthExpiresAt: transaction.expiresAt.toISOString()
    });
    return;
  }

  await UserModel.updateOne(
    { _id: user._id },
    { $set: { lastLoginAt: new Date() } }
  ).exec();

  const token = signSessionToken({
    userId: user._id.toString(),
    role: user.role,
    tokenVersion: user.tokenVersion
  });

  res.cookie(SESSION_COOKIE, token, sessionCookieOptions);

  await writeAudit(req, {
    action: "auth.login.success",
    resourceType: "auth",
    resourceId: user._id.toString(),
    actorId: user._id.toString(),
    actorRole: user.role,
    metadata: { factors: ["password"] }
  });

  res.status(200).json({
    user: serializeUser(user),
    doctor: null,
    patient: patient ? serializePatient(patient) : null
  });
}

export async function registerPatient(
  req: Request,
  res: Response
): Promise<void> {
  const body = req.body as RegisterPatientBody;
  const { user, patient } = await registerPatientAccount({
    fullName: body.fullName,
    email: body.email,
    mobile: body.mobile,
    password: body.password
  });

  // Self-registration deliberately does not start a session. The new account
  // signs in through the normal login flow so the role gate is always applied.
  await writeAudit(req, {
    action: "auth.register.patient",
    resourceType: "auth",
    resourceId: user._id.toString(),
    actorId: user._id.toString(),
    actorRole: user.role,
    patientId: patient._id.toString(),
    metadata: { patientCode: patient.patientCode }
  });

  res.status(201).json({
    user: serializeUser(user),
    doctor: null,
    patient: serializePatient(patient)
  });
}

export async function cancelPendingLogin(
  req: Request,
  res: Response
): Promise<void> {
  await cancelPreAuth(req);
  clearPreAuthCookie(res);
  res.status(200).json({ success: true });
}

export async function logout(req: Request, res: Response): Promise<void> {
  if (req.user) {
    await UserModel.updateOne(
      { _id: req.user.id },
      { $inc: { tokenVersion: 1 } }
    ).exec();

    await writeAudit(req, {
      action: "auth.logout",
      resourceType: "auth",
      resourceId: req.user.id,
      metadata: { revokedSessions: "all" }
    });
  }

  res.clearCookie(SESSION_COOKIE, { path: "/" });
  clearPreAuthCookie(res);
  res.status(200).json({ success: true });
}

export async function me(req: Request, res: Response): Promise<void> {
  const user = await UserModel.findById(req.user?.id).exec();

  if (!user || user.status !== "active") {
    throw new HttpError(401, "Authentication required.");
  }

  const [doctor, patient] = await Promise.all([
    user.role === "doctor"
      ? DoctorModel.findOne({ userId: user._id }).exec()
      : Promise.resolve(null),
    user.role === "patient"
      ? loadPatientProfile(user._id.toString())
      : Promise.resolve(null)
  ]);

  if (user.role === "patient" && (!patient || patient.status !== "active")) {
    throw new HttpError(401, "Authentication required.");
  }

  res.status(200).json({
    user: serializeUser(user),
    doctor: doctor ? serializeDoctor(doctor) : null,
    patient: patient ? serializePatient(patient) : null
  });
}


interface PreAuthPasswordChangeBody {
  newPassword: string;
  confirmPassword: string;
}

export async function completePreAuthPasswordChange(
  req: Request,
  res: Response
): Promise<void> {
  const body = req.body as PreAuthPasswordChangeBody;
  if (!body.newPassword || body.newPassword !== body.confirmPassword) {
    throw new HttpError(400, "Passwords do not match.");
  }

  const { transaction, user } = await requirePreAuth(req, "password_change");
  if (await verifyPassword(body.newPassword, user.passwordHash)) {
    throw new HttpError(400, "Choose a password different from your temporary password.");
  }
  const passwordHash = await hashPassword(body.newPassword);

  user.passwordHash = passwordHash;
  user.mustChangePassword = false;
  user.passwordExpiresAt = undefined;
  user.tokenVersion += 1;
  await user.save();

  const consumed = await consumePreAuthTransaction(transaction);
  if (!consumed) {
    throw new HttpError(401, "This sign-in attempt has expired. Enter your password again.");
  }

  // After mandatory password change, require passkey enrollment/authentication.
  // A fresh pre-auth transaction is issued for the next step.
  const activePasskeys = await countActiveCredentials(user._id.toString());
  const nextPurpose = activePasskeys > 0 ? "authentication" : "enrollment";
  const { rawToken, transaction: nextTx } = await createPreAuthTransaction(user, nextPurpose as any);
  res.clearCookie(SESSION_COOKIE, { path: "/" });
  attachPreAuthCookie(res, rawToken);

  await writeAudit(req, {
    action: "auth.password.changed_first_login",
    resourceType: "auth",
    resourceId: user._id.toString(),
    actorId: user._id.toString(),
    actorRole: user.role,
    metadata: { nextStep: nextPurpose }
  });

  res.status(200).json({
    stage: "passkey_required",
    enrollmentRequired: activePasskeys === 0,
    passwordChangeRequired: false,
    role: user.role,
    preAuthExpiresAt: nextTx.expiresAt.toISOString()
  });
}
