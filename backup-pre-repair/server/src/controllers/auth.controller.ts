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

interface LoginBody {
  email: string;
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

export async function login(req: Request, res: Response): Promise<void> {
  const { email, password, role } = req.body as LoginBody;

  const user = await UserModel.findOne({ email })
    .select("+passwordHash")
    .exec();

  const passwordMatches = await verifyPassword(
    password,
    user?.passwordHash ?? DUMMY_PASSWORD_HASH
  );

  if (!user || user.role !== role || user.status !== "active") {
    await writeAudit(req, {
      action: "auth.login.failed",
      resourceType: "auth",
      actorRole: role,
      metadata: { email, reason: "unknown_account_or_role" }
    });
    throw new HttpError(401, "Invalid email or password.");
  }

  if (!passwordMatches) {
    await writeAudit(req, {
      action: "auth.login.failed",
      resourceType: "auth",
      actorId: user._id.toString(),
      actorRole: user.role,
      metadata: { reason: "invalid_password" }
    });
    throw new HttpError(401, "Invalid email or password.");
  }

  const patient =
    user.role === "patient" ? await loadPatientProfile(user._id.toString()) : null;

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

  const doctor =
    user.role === "doctor"
      ? await DoctorModel.findOne({ userId: user._id }).exec()
      : null;

  await writeAudit(req, {
    action: "auth.login.success",
    resourceType: "auth",
    resourceId: user._id.toString(),
    actorId: user._id.toString(),
    actorRole: user.role
  });

  res.status(200).json({
    user: serializeUser(user),
    doctor: doctor ? serializeDoctor(doctor) : null,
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

  const token = signSessionToken({
    userId: user._id.toString(),
    role: user.role,
    tokenVersion: user.tokenVersion
  });

  res.cookie(SESSION_COOKIE, token, sessionCookieOptions);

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
