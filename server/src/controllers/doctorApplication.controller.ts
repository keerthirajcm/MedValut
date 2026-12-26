import type { Request, Response } from "express";
import mongoose from "mongoose";
import { env } from "../config/env";
import { DoctorApplicationModel } from "../models/DoctorApplication";
import { FileAssetModel } from "../models/FileAsset";
import { UserModel } from "../models/User";
import { approveDoctorApplication } from "../services/doctorApproval.service";
import {
  buildApplicationRef,
  createEmailVerificationToken,
  createTrackingToken,
  normalizeEmail
} from "../services/doctorApplication.service";
import {
  buildApplicationStatusEmail,
  buildDoctorApprovalEmail
} from "../services/emailTemplates";
import { isSmtpConfigured, sendMail } from "../services/mail.service";
import { persistUpload, unlinkStoredUpload } from "../services/storage.service";
import { writeAudit } from "../utils/audit";
import {
  generateTemporaryPassword,
  hashPassword,
  sha256
} from "../utils/crypto";
import { HttpError } from "../utils/httpError";
import { assertObjectId } from "../utils/ids";
import { sendStoredFile } from "../utils/sendFile";

const REQUIRED_FIELDS = [
  "fullName",
  "dateOfBirth",
  "gender",
  "email",
  "mobile",
  "address",
  "city",
  "state",
  "pinCode",
  "medicalQualification",
  "specialization",
  "yearsOfExperience",
  "medicalCouncilName",
  "medicalRegistrationNumber",
  "medicalRegistrationYear",
  "hospitalName",
  "workplaceAddress"
] as const;

const REQUIRED_DOCUMENT_FIELDS = [
  ["profilePhoto", "profile_photo", "Profile Photograph"],
  ["medicalDegree", "medical_degree", "Medical Degree Certificate"],
  [
    "medicalCouncilRegistration",
    "medical_council_registration",
    "Medical Council Registration Certificate"
  ],
  ["governmentId", "government_id", "Government-Issued Identity Proof"]
] as const;

const OPTIONAL_DOCUMENT_FIELDS: Array<[string, string, string]> = [
  ["specializationCertificate", "specialization_certificate", "Specialization Certificate"],
  ["postgraduateCertificate", "postgraduate_certificate", "Postgraduate Certificate"],
  ["experienceCertificate", "experience_certificate", "Experience Certificate"],
  ["hospitalAffiliationCertificate", "hospital_affiliation", "Hospital Affiliation Certificate"]
];

const SUBMITTABLE_STATUSES = [
  "pending_email_verification",
  "submitted",
  "under_review",
  "correction_required"
];

function parseBoolean(value: unknown): boolean {
  return value === true || value === "true" || value === "on" || value === "1";
}

function safeDate(value: string): Date {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) throw new HttpError(400, "Invalid date value.");
  return date;
}

function getFile(req: Request, field: string): Express.Multer.File | undefined {
  const files = req.files as Record<string, Express.Multer.File[]> | undefined;
  return files?.[field]?.[0];
}

function getFiles(req: Request, field: string): Express.Multer.File[] {
  const files = req.files as Record<string, Express.Multer.File[]> | undefined;
  return files?.[field] ?? [];
}

function appBaseUrl(): string {
  return env.appBaseUrl.replace(/\/$/, "");
}

function validateApplicationFields(body: Record<string, string>): void {
  for (const field of REQUIRED_FIELDS) {
    if (!String(body[field] ?? "").trim()) {
      throw new HttpError(400, `Missing required field: ${field}.`);
    }
  }

  if (!parseBoolean(body.declarationAccepted)) {
    throw new HttpError(400, "You must accept the declaration before submitting.");
  }

  const yearsOfExperience = Number(body.yearsOfExperience);
  const registrationYear = Number(body.medicalRegistrationYear);
  if (!Number.isInteger(yearsOfExperience) || yearsOfExperience < 0 || yearsOfExperience > 80) {
    throw new HttpError(400, "Years of experience must be between 0 and 80.");
  }
  if (!Number.isInteger(registrationYear) || registrationYear < 1900 || registrationYear > 2100) {
    throw new HttpError(400, "Registration year must be between 1900 and 2100.");
  }
}

function validateApplicationFiles(req: Request): void {
  for (const [field] of REQUIRED_DOCUMENT_FIELDS) {
    if (!getFile(req, field)) {
      throw new HttpError(
        400,
        "Profile photo, medical degree, medical council registration, and government ID are required."
      );
    }
  }
}

function applicationValues(body: Record<string, string>) {
  const yearsOfExperience = Number(body.yearsOfExperience);
  const medicalRegistrationYear = Number(body.medicalRegistrationYear);

  return {
    fullName: String(body.fullName).trim(),
    dateOfBirth: safeDate(String(body.dateOfBirth)),
    gender: String(body.gender) as "male" | "female" | "other",
    mobile: String(body.mobile).trim(),
    address: String(body.address).trim(),
    city: String(body.city).trim(),
    state: String(body.state).trim(),
    pinCode: String(body.pinCode).trim(),
    medicalQualification: String(body.medicalQualification).trim(),
    specialization: String(body.specialization).trim(),
    yearsOfExperience,
    medicalCouncilName: String(body.medicalCouncilName).trim(),
    medicalRegistrationNumber: String(body.medicalRegistrationNumber).trim(),
    medicalRegistrationYear,
    hospitalName: String(body.hospitalName).trim(),
    workplaceAddress: String(body.workplaceAddress).trim(),
    declarationAcceptedAt: new Date()
  };
}

async function persistApplicationDocuments(
  req: Request,
  applicationId: mongoose.Types.ObjectId,
  uploadedAt: Date
): Promise<{
  documents: any[];
  profilePhotoFileId: mongoose.Types.ObjectId;
  fileIds: mongoose.Types.ObjectId[];
}> {
  const documents: any[] = [];
  const fileIds: mongoose.Types.ObjectId[] = [];

  const pushDoc = async (file: Express.Multer.File, type: string, label: string) => {
    const fileId = await persistUpload({
      file,
      ownerType: "doctor_application_document",
      applicationId,
      uploadedByRole: "applicant",
      subdirectory: `doctor-applications/${applicationId.toString()}`
    });
    fileIds.push(fileId);
    documents.push({
      type,
      label,
      fileId,
      originalName: file.originalname,
      mimeType: file.mimetype,
      uploadedAt,
      verificationStatus: "pending"
    });
    return fileId;
  };

  let profilePhotoFileId: mongoose.Types.ObjectId | undefined;
  for (const [field, type, label] of REQUIRED_DOCUMENT_FIELDS) {
    const fileId = await pushDoc(getFile(req, field)!, type, label);
    if (field === "profilePhoto") profilePhotoFileId = fileId;
  }
  for (const [field, type, label] of OPTIONAL_DOCUMENT_FIELDS) {
    const file = getFile(req, field);
    if (file) await pushDoc(file, type, label);
  }
  for (const file of getFiles(req, "supportingDocuments")) {
    await pushDoc(file, "supporting_document", "Supporting Document");
  }

  return {
    documents,
    profilePhotoFileId: profilePhotoFileId!,
    fileIds
  };
}

async function removeStoredFiles(fileIds: mongoose.Types.ObjectId[]): Promise<void> {
  for (const fileId of fileIds) {
    await unlinkStoredUpload(fileId).catch(() => undefined);
    await FileAssetModel.deleteOne({ _id: fileId }).exec().catch(() => undefined);
  }
}

async function currentApplicationFileIds(application: any): Promise<mongoose.Types.ObjectId[]> {
  const ids = new Set<string>();
  for (const doc of application.documents ?? []) {
    ids.add(doc.fileId.toString());
  }
  if (application.profilePhotoFileId) {
    ids.add(application.profilePhotoFileId.toString());
  }
  return [...ids].map((id) => new mongoose.Types.ObjectId(id));
}

async function notifyStatusEmail(
  application: any,
  status: "submitted" | "correction_required" | "rejected",
  message?: string,
  trackingToken?: string
): Promise<void> {
  if (!isSmtpConfigured()) return;

  const trackingUrl = trackingToken
    ? `${appBaseUrl()}/doctor-application/status?ref=${encodeURIComponent(application.applicationRef)}&token=${encodeURIComponent(trackingToken)}`
    : undefined;
  const payload = buildApplicationStatusEmail({
    doctorName: application.fullName,
    applicationRef: application.applicationRef,
    status,
    message,
    trackingUrl
  });
  await sendMail({ to: application.email, ...payload });
}

function serializeApplication(app: any) {
  return {
    id: app._id.toString(),
    applicationRef: app.applicationRef,
    status: app.status,
    fullName: app.fullName,
    dateOfBirth: app.dateOfBirth?.toISOString?.() ?? null,
    gender: app.gender,
    email: app.email,
    emailVerifiedAt: app.emailVerifiedAt?.toISOString?.() ?? null,
    mobile: app.mobile,
    address: app.address,
    city: app.city,
    state: app.state,
    pinCode: app.pinCode,
    medicalQualification: app.medicalQualification,
    specialization: app.specialization,
    yearsOfExperience: app.yearsOfExperience,
    medicalCouncilName: app.medicalCouncilName,
    medicalRegistrationNumber: app.medicalRegistrationNumber,
    medicalRegistrationYear: app.medicalRegistrationYear,
    hospitalName: app.hospitalName,
    workplaceAddress: app.workplaceAddress,
    documents: (app.documents || []).map((doc: any) => {
      const fileId = doc.fileId?.toString?.() ?? String(doc.fileId);
      return {
        type: doc.type,
        label: doc.label,
        fileId,
        originalName: doc.originalName,
        mimeType: doc.mimeType,
        uploadedAt: doc.uploadedAt?.toISOString?.() ?? null,
        verificationStatus: doc.verificationStatus,
        reviewerNote: doc.reviewerNote ?? null,
        url: `/api/admin/doctor-applications/${app._id.toString()}/documents/${fileId}`
      };
    }),
    declarationAcceptedAt: app.declarationAcceptedAt?.toISOString?.() ?? null,
    submittedAt: app.submittedAt?.toISOString?.() ?? null,
    reviewedAt: app.reviewedAt?.toISOString?.() ?? null,
    reviewNotes: app.reviewNotes ?? null,
    correctionMessage: app.correctionMessage ?? null,
    rejectionReason: app.rejectionReason ?? null,
    assignedDoctorCode: app.assignedDoctorCode ?? null,
    credentialDeliveryStatus: app.credentialDeliveryStatus ?? "not_required",
    credentialEmailSentAt: app.credentialEmailSentAt?.toISOString?.() ?? null,
    credentialEmailError: app.credentialEmailError ?? null,
    temporaryPasswordExpiresAt: app.temporaryPasswordExpiresAt?.toISOString?.() ?? null,
    createdAt: app.createdAt?.toISOString?.() ?? null,
    updatedAt: app.updatedAt?.toISOString?.() ?? null
  };
}

export async function createDoctorApplication(req: Request, res: Response): Promise<void> {
  const body = req.body as Record<string, string>;
  validateApplicationFields(body);
  validateApplicationFiles(req);

  const email = String(body.email).trim();
  const emailNormalized = normalizeEmail(email);
  const existingUser = await UserModel.findOne({ email: emailNormalized }).select("_id").exec();
  if (existingUser) {
    throw new HttpError(409, "An account with this email already exists. Sign in instead.");
  }

  const activeFilter = {
    emailNormalized,
    status: { $in: [...SUBMITTABLE_STATUSES, "approved"] }
  };
  const activeApplication = await DoctorApplicationModel.findOne(activeFilter as any).exec();
  if (activeApplication) {
    throw new HttpError(
      409,
      "An application for this email already exists. Use application tracking or sign in."
    );
  }

  const now = new Date();
  const applicationRef = await buildApplicationRef();
  const verification = createEmailVerificationToken();
  const tracking = createTrackingToken();
  const values = applicationValues(body);

  const application = await DoctorApplicationModel.create({
    applicationRef,
    status: "pending_email_verification",
    ...values,
    email,
    emailNormalized,
    emailVerificationTokenHash: verification.hash,
    emailVerificationExpiresAt: verification.expiresAt,
    emailVerificationSentAt: now,
    trackingTokenHash: tracking.hash,
    documents: [],
    auditTrail: [{ at: now, action: "created", note: "Doctor application created." }]
  } as any);

  let fileIds: mongoose.Types.ObjectId[] = [];
  try {
    const persisted = await persistApplicationDocuments(req, application._id, now);
    fileIds = persisted.fileIds;
    application.documents = persisted.documents as any;
    application.profilePhotoFileId = persisted.profilePhotoFileId as any;
    await application.save();
  } catch (error) {
    await removeStoredFiles(fileIds);
    await DoctorApplicationModel.deleteOne({ _id: application._id }).exec().catch(() => undefined);
    throw error;
  }

  const verifyUrl = `${appBaseUrl()}/doctor-application/verify-email?token=${encodeURIComponent(verification.raw)}`;
  const trackingUrl = `${appBaseUrl()}/doctor-application/status?ref=${encodeURIComponent(applicationRef)}&token=${encodeURIComponent(tracking.raw)}`;

  let verificationEmailSent = false;
  let verificationEmailError: string | null = null;
  if (isSmtpConfigured()) {
    try {
      const emailPayload = buildApplicationStatusEmail({
        doctorName: application.fullName,
        applicationRef,
        status: "email_verification",
        verificationUrl: verifyUrl,
        trackingUrl
      });
      await sendMail({ to: application.email, ...emailPayload });
      verificationEmailSent = true;
    } catch (error) {
      verificationEmailError = error instanceof Error ? error.message : "Email delivery failed.";
      application.emailVerificationError = verificationEmailError;
      await application.save();
    }
  } else {
    verificationEmailError = "SMTP is not configured.";
    application.emailVerificationError = verificationEmailError;
    await application.save();
  }

  await writeAudit(req, {
    action: "doctor_application.created",
    resourceType: "doctor_application",
    resourceId: application._id.toString(),
    metadata: {
      applicationRef,
      email: application.emailNormalized,
      verificationEmailSent
    }
  });

  res.status(201).json({
    application: {
      applicationRef,
      status: application.status,
      email: application.email,
      emailVerificationRequired: true
    },
    tracking: {
      applicationRef,
      trackingToken: tracking.raw,
      trackingUrl
    },
    emailDelivery: {
      configured: isSmtpConfigured(),
      verificationEmailSent,
      verificationEmailError
    },
    verificationUrl: verifyUrl
  });
}

export async function verifyDoctorApplicationEmail(req: Request, res: Response): Promise<void> {
  const token = String((req.body as any)?.token || "").trim();
  if (!token) throw new HttpError(400, "Verification token is required.");

  const app = await DoctorApplicationModel.findOne({
    emailVerificationTokenHash: sha256(token),
    emailVerificationExpiresAt: { $gt: new Date() }
  }).exec();
  if (!app) throw new HttpError(400, "Verification link is invalid or expired.");

  app.emailVerifiedAt = new Date();
  app.emailVerificationTokenHash = undefined as any;
  app.emailVerificationExpiresAt = undefined as any;
  app.emailVerificationError = undefined as any;
  if (app.status === "pending_email_verification") {
    app.status = "submitted";
    app.submittedAt = new Date();
  }
  app.auditTrail.push({
    at: new Date(),
    action: "email_verified",
    note: "Applicant verified email ownership."
  } as any);
  await app.save();

  await notifyStatusEmail(app, "submitted").catch((error) => {
    console.error("[doctor-application] Submission email failed:", error);
  });

  await writeAudit(req, {
    action: "doctor_application.email_verified",
    resourceType: "doctor_application",
    resourceId: app._id.toString(),
    metadata: { applicationRef: app.applicationRef }
  });

  res.status(200).json({
    application: {
      id: app._id.toString(),
      applicationRef: app.applicationRef,
      status: app.status,
      emailVerified: true,
      submittedAt: app.submittedAt?.toISOString?.() ?? null
    }
  });
}

/**
 * Public correction resubmission. The tracking token proves ownership of the
 * application; the application reference is deliberately not a login ID.
 */
export async function resubmitDoctorApplication(req: Request, res: Response): Promise<void> {
  const id = assertObjectId(req.params.id);
  const body = req.body as Record<string, string>;
  const trackingToken = String(body.trackingToken || "").trim();
  if (!trackingToken) throw new HttpError(400, "Tracking token is required.");

  const app = await DoctorApplicationModel.findById(id).exec();
  if (!app) throw new HttpError(404, "Doctor application not found.");
  if (sha256(trackingToken) !== app.trackingTokenHash) {
    throw new HttpError(404, "Doctor application not found.");
  }
  if (app.status !== "correction_required") {
    throw new HttpError(409, "Only applications requesting correction can be resubmitted.");
  }
  if (!app.emailVerifiedAt) {
    throw new HttpError(409, "Verify your email before resubmitting.");
  }

  validateApplicationFields(body);
  validateApplicationFiles(req);

  const previousFileIds = await currentApplicationFileIds(app);
  const now = new Date();
  const persisted = await persistApplicationDocuments(req, app._id, now);

  Object.assign(app, applicationValues(body));
  app.documents = persisted.documents as any;
  app.profilePhotoFileId = persisted.profilePhotoFileId as any;
  app.status = "submitted";
  app.submittedAt = now;
  app.reviewedAt = undefined as any;
  app.reviewedBy = undefined as any;
  app.correctionMessage = undefined as any;
  app.rejectionReason = undefined as any;
  app.auditTrail.push({
    at: now,
    action: "correction_resubmitted",
    note: "Applicant resubmitted the application after correction request."
  } as any);
  await app.save();

  await removeStoredFiles(previousFileIds);

  await notifyStatusEmail(app, "submitted").catch((error) => {
    console.error("[doctor-application] Resubmission email failed:", error);
  });

  await writeAudit(req, {
    action: "doctor_application.correction_resubmitted",
    resourceType: "doctor_application",
    resourceId: app._id.toString(),
    metadata: { applicationRef: app.applicationRef }
  });

  res.status(200).json({
    application: {
      applicationRef: app.applicationRef,
      status: app.status,
      submittedAt: app.submittedAt?.toISOString?.() ?? null
    },
    tracking: {
      applicationRef: app.applicationRef,
      trackingToken
    }
  });
}

export async function getDoctorApplicationStatus(req: Request, res: Response): Promise<void> {
  const ref = String(req.query.ref || "").trim().toUpperCase();
  const token = String(req.query.token || "").trim();
  if (!ref || !token) throw new HttpError(400, "Application reference and tracking token are required.");

  const app = await DoctorApplicationModel.findOne({ applicationRef: ref }).exec();
  if (!app || sha256(token) !== app.trackingTokenHash) {
    throw new HttpError(404, "Application not found.");
  }

  res.status(200).json({
    application: {
      applicationRef: app.applicationRef,
      status: app.status,
      fullName: app.fullName,
      email: app.email,
      submittedAt: app.submittedAt?.toISOString?.() ?? null,
      reviewedAt: app.reviewedAt?.toISOString?.() ?? null,
      correctionMessage: app.correctionMessage ?? null,
      rejectionReason: app.rejectionReason ?? null,
      assignedDoctorCode: app.assignedDoctorCode ?? null,
      credentialDeliveryStatus: app.credentialDeliveryStatus ?? "not_required",
      credentialEmailSentAt: app.credentialEmailSentAt?.toISOString?.() ?? null,
      temporaryPasswordExpiresAt: app.temporaryPasswordExpiresAt?.toISOString?.() ?? null,
      emailVerifiedAt: app.emailVerifiedAt?.toISOString?.() ?? null
    }
  });
}

function parsePagination(req: Request) {
  const page = Math.max(1, Number(req.query.page || 1) || 1);
  const pageSize = Math.min(100, Math.max(1, Number(req.query.pageSize || 20) || 20));
  return { page, pageSize, skip: (page - 1) * pageSize };
}

export async function listDoctorApplications(req: Request, res: Response): Promise<void> {
  const { page, pageSize, skip } = parsePagination(req);
  const search = String(req.query.search || "").trim();
  const status = String(req.query.status || "").trim();
  const filter: any = {};

  if (status) filter.status = status;
  if (search) {
    const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const rx = new RegExp(escaped, "i");
    filter.$or = [
      { applicationRef: rx },
      { fullName: rx },
      { email: rx },
      { specialization: rx },
      { medicalRegistrationNumber: rx },
      { mobile: rx },
      { assignedDoctorCode: rx }
    ];
  }

  const [items, total, pending, underReview, correctionRequired, approved, rejected, totalAll] =
    await Promise.all([
      DoctorApplicationModel.find(filter).sort({ createdAt: -1 }).skip(skip).limit(pageSize).exec(),
      DoctorApplicationModel.countDocuments(filter).exec(),
      DoctorApplicationModel.countDocuments({
        status: { $in: ["pending_email_verification", "submitted"] }
      }).exec(),
      DoctorApplicationModel.countDocuments({ status: "under_review" }).exec(),
      DoctorApplicationModel.countDocuments({ status: "correction_required" }).exec(),
      DoctorApplicationModel.countDocuments({ status: "approved" }).exec(),
      DoctorApplicationModel.countDocuments({ status: "rejected" }).exec(),
      DoctorApplicationModel.countDocuments({}).exec()
    ]);

  res.status(200).json({
    applications: items.map(serializeApplication),
    stats: { total: totalAll, pending, underReview, correctionRequired, approved, rejected },
    pagination: { page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) }
  });
}

export async function getDoctorApplication(req: Request, res: Response): Promise<void> {
  const id = assertObjectId(req.params.id);
  const app = await DoctorApplicationModel.findById(id).exec();
  if (!app) throw new HttpError(404, "Doctor application not found.");
  res.status(200).json({ application: serializeApplication(app) });
}

export async function reviewDoctorApplication(req: Request, res: Response): Promise<void> {
  const id = assertObjectId(req.params.id);
  const { action, notes, message, documentReviews } = req.body as any;
  const app = await DoctorApplicationModel.findById(id).exec();
  if (!app) throw new HttpError(404, "Doctor application not found.");

  const adminId = new mongoose.Types.ObjectId(req.user!.id);
  const now = new Date();

  if (Array.isArray(documentReviews)) {
    for (const review of documentReviews) {
      const doc = (app.documents || []).find(
        (d: any) => d.fileId.toString() === String(review.fileId)
      );
      if (!doc) continue;
      if (review.status) doc.verificationStatus = review.status;
      if (typeof review.note === "string") doc.reviewerNote = review.note.trim() || undefined;
    }
  }

  if (action === "mark_under_review") {
    if (["approved", "rejected"].includes(app.status)) {
      throw new HttpError(409, "Approved/rejected applications cannot be moved to under review.");
    }
    app.status = "under_review";
    app.reviewNotes = notes?.trim() || app.reviewNotes;
    app.auditTrail.push({ at: now, by: adminId, action: "under_review", note: notes } as any);
  } else if (action === "request_correction") {
    if (["approved", "rejected"].includes(app.status)) {
      throw new HttpError(409, "Cannot request correction for an approved/rejected application.");
    }
    const correctionMessage = String(message || notes || "").trim();
    if (!correctionMessage) throw new HttpError(400, "A correction message is required.");
    app.status = "correction_required";
    app.correctionMessage = correctionMessage;
    app.reviewedAt = now;
    app.reviewedBy = adminId as any;
    app.auditTrail.push({
      at: now,
      by: adminId,
      action: "correction_requested",
      note: correctionMessage
    } as any);
    await app.save();
    await notifyStatusEmail(app, "correction_required", correctionMessage).catch((error) => {
      console.error("[doctor-application] Correction email failed:", error);
    });
  } else if (action === "reject") {
    if (app.status === "approved") {
      throw new HttpError(409, "Approved applications cannot be rejected.");
    }
    const rejectionReason = String(message || notes || "").trim();
    if (!rejectionReason) throw new HttpError(400, "A rejection reason is required.");
    app.status = "rejected";
    app.rejectionReason = rejectionReason;
    app.reviewedAt = now;
    app.reviewedBy = adminId as any;
    app.auditTrail.push({
      at: now,
      by: adminId,
      action: "rejected",
      note: rejectionReason
    } as any);
    await app.save();
    await notifyStatusEmail(app, "rejected", rejectionReason).catch((error) => {
      console.error("[doctor-application] Rejection email failed:", error);
    });
  } else if (action === "save_review") {
    app.reviewNotes = notes?.trim() || app.reviewNotes;
    app.auditTrail.push({ at: now, by: adminId, action: "review_saved", note: notes } as any);
  } else {
    throw new HttpError(400, "Unsupported review action.");
  }

  await app.save();
  await writeAudit(req, {
    action: "doctor_application.reviewed",
    resourceType: "doctor_application",
    resourceId: app._id.toString(),
    metadata: { action, applicationRef: app.applicationRef, status: app.status }
  });
  res.status(200).json({ application: serializeApplication(app) });
}

export async function approveDoctorApplicationHandler(req: Request, res: Response): Promise<void> {
  const id = assertObjectId(req.params.id);
  const notes = String((req.body as any)?.notes || "").trim();
  const result = await approveDoctorApplication({
    applicationId: id,
    adminUserId: req.user!.id,
    notes
  });

  let emailSent = false;
  let emailError: string | null = null;
  const app = result.application;

  if (isSmtpConfigured()) {
    try {
      const payload = buildDoctorApprovalEmail({
        doctorName: app.fullName,
        doctorId: result.doctorId,
        email: app.email,
        temporaryPassword: result.temporaryPassword,
        expiresAt: result.temporaryPasswordExpiresAt
      });
      await sendMail({ to: app.email, ...payload });
      emailSent = true;
      app.credentialDeliveryStatus = "sent";
      app.credentialEmailSentAt = new Date();
      app.credentialEmailError = undefined as any;
      app.auditTrail.push({
        at: new Date(),
        by: new mongoose.Types.ObjectId(req.user!.id),
        action: "credentials_email_sent",
        note: "Approval email sent."
      } as any);
    } catch (error) {
      emailError = error instanceof Error ? error.message : "Failed to send email.";
      app.credentialDeliveryStatus = "failed";
      app.credentialEmailError = emailError;
      app.auditTrail.push({
        at: new Date(),
        by: new mongoose.Types.ObjectId(req.user!.id),
        action: "credentials_email_failed",
        note: emailError
      } as any);
    }
  } else {
    emailError = "SMTP is not configured.";
    app.credentialDeliveryStatus = "failed";
    app.credentialEmailError = emailError;
  }
  await app.save();

  res.status(200).json({
    application: serializeApplication(app),
    doctor: {
      id: result.doctor._id.toString(),
      doctorId: result.doctorId,
      name: result.user.name,
      email: result.user.email
    },
    credentialDelivery: {
      emailSent,
      emailError,
      temporaryPasswordExpiresAt: result.temporaryPasswordExpiresAt.toISOString()
    }
  });
}

export async function resendDoctorCredentials(req: Request, res: Response): Promise<void> {
  const id = assertObjectId(req.params.id);
  const app = await DoctorApplicationModel.findById(id).exec();
  if (!app) throw new HttpError(404, "Doctor application not found.");
  if (app.status !== "approved" || !app.approvedUserId || !app.assignedDoctorCode) {
    throw new HttpError(409, "Credentials can only be reissued for an approved application.");
  }

  const user = await UserModel.findById(app.approvedUserId).select("+passwordHash").exec();
  if (!user) throw new HttpError(404, "Approved doctor account not found.");

  // Reissuing invalidates the previous temporary password and token version,
  // but never reserves another Doctor ID or creates another account.
  const temporaryPassword = generateTemporaryPassword(20);
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
  user.passwordHash = await hashPassword(temporaryPassword);
  user.mustChangePassword = true;
  user.passwordExpiresAt = expiresAt;
  user.tokenVersion += 1;
  await user.save();

  app.temporaryPasswordExpiresAt = expiresAt;
  app.lastCredentialIssuedAt = new Date();
  app.credentialDeliveryStatus = "pending";
  app.credentialEmailError = undefined as any;

  let emailSent = false;
  let emailError: string | null = null;
  if (isSmtpConfigured()) {
    try {
      const payload = buildDoctorApprovalEmail({
        doctorName: app.fullName,
        doctorId: app.assignedDoctorCode,
        email: app.email,
        temporaryPassword,
        expiresAt
      });
      await sendMail({ to: app.email, ...payload });
      emailSent = true;
      app.credentialDeliveryStatus = "sent";
      app.credentialEmailSentAt = new Date();
      app.auditTrail.push({
        at: new Date(),
        by: new mongoose.Types.ObjectId(req.user!.id),
        action: "credentials_reissued_sent"
      } as any);
    } catch (error) {
      emailError = error instanceof Error ? error.message : "Failed to send email.";
      app.credentialDeliveryStatus = "failed";
      app.credentialEmailError = emailError;
      app.auditTrail.push({
        at: new Date(),
        by: new mongoose.Types.ObjectId(req.user!.id),
        action: "credentials_reissue_failed",
        note: emailError
      } as any);
    }
  } else {
    emailError = "SMTP is not configured.";
    app.credentialDeliveryStatus = "failed";
    app.credentialEmailError = emailError;
  }
  await app.save();

  await writeAudit(req, {
    action: "doctor_application.credentials_reissued",
    resourceType: "doctor_application",
    resourceId: app._id.toString(),
    metadata: { applicationRef: app.applicationRef, emailSent }
  });

  res.status(200).json({
    application: serializeApplication(app),
    credentialDelivery: {
      emailSent,
      emailError,
      temporaryPasswordExpiresAt: expiresAt.toISOString()
    }
  });
}

export async function downloadDoctorApplicationDocument(req: Request, res: Response): Promise<void> {
  const appId = assertObjectId(req.params.id);
  const fileId = assertObjectId(req.params.fileId);
  const app = await DoctorApplicationModel.findById(appId).exec();
  if (!app) throw new HttpError(404, "Doctor application not found.");

  const belongs =
    (app.documents || []).some((doc: any) => doc.fileId.toString() === fileId) ||
    app.profilePhotoFileId?.toString() === fileId;
  if (!belongs) throw new HttpError(404, "Document not found for this application.");

  const file = await FileAssetModel.findById(fileId).exec();
  if (!file) throw new HttpError(404, "Stored file not found.");

  await writeAudit(req, {
    action: "doctor_application.document.download",
    resourceType: "doctor_application",
    resourceId: app._id.toString(),
    metadata: { fileId, applicationRef: app.applicationRef }
  });
  await sendStoredFile(res, file, String(req.query.download || "") === "1");
}
