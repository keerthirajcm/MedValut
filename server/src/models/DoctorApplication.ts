import { model, Schema, type Types } from "mongoose";
import { baseSchemaOptions } from "./common";

export const DOCTOR_APPLICATION_STATUSES = [
  "pending_email_verification",
  "submitted",
  "under_review",
  "correction_required",
  "approved",
  "rejected"
] as const;

export type DoctorApplicationStatus =
  (typeof DOCTOR_APPLICATION_STATUSES)[number];

export const DOCTOR_DOCUMENT_TYPES = [
  "medical_degree",
  "medical_council_registration",
  "government_id",
  "profile_photo",
  "specialization_certificate",
  "postgraduate_certificate",
  "experience_certificate",
  "hospital_affiliation",
  "supporting_document"
] as const;

export type DoctorDocumentType = (typeof DOCTOR_DOCUMENT_TYPES)[number];

export interface ApplicationDocument {
  type: DoctorDocumentType;
  label: string;
  fileId: Types.ObjectId;
  originalName: string;
  mimeType: string;
  uploadedAt: Date;
  verificationStatus: "pending" | "verified" | "invalid";
  reviewerNote?: string;
}

export interface ApplicationAuditEntry {
  at: Date;
  by?: Types.ObjectId;
  action: string;
  note?: string;
  metadata?: Record<string, unknown>;
}

export interface DoctorApplicationDocument {
  _id: Types.ObjectId;
  applicationRef: string;
  status: DoctorApplicationStatus;
  applicationStatus: number;
  fullName: string;
  dateOfBirth: Date;
  gender: "male" | "female" | "other";
  profilePhotoFileId?: Types.ObjectId;
  email: string;
  emailNormalized: string;
  emailVerifiedAt?: Date;
  emailVerificationTokenHash?: string;
  emailVerificationExpiresAt?: Date;
  emailVerificationSentAt?: Date;
  emailVerificationError?: string;
  trackingTokenHash?: string;
  mobile: string;
  address: string;
  city: string;
  state: string;
  pinCode: string;
  medicalQualification: string;
  specialization: string;
  yearsOfExperience: number;
  medicalCouncilName: string;
  medicalRegistrationNumber: string;
  medicalRegistrationYear: number;
  hospitalName: string;
  workplaceAddress: string;
  documents: ApplicationDocument[];
  declarationAcceptedAt?: Date;
  submittedAt?: Date;
  reviewedAt?: Date;
  reviewedBy?: Types.ObjectId;
  reviewNotes?: string;
  correctionMessage?: string;
  rejectionReason?: string;
  approvedDoctorId?: Types.ObjectId;
  approvedUserId?: Types.ObjectId;
  assignedDoctorCode?: string;
  credentialDeliveryStatus?: "pending" | "sent" | "failed" | "not_required";
  credentialEmailSentAt?: Date;
  credentialEmailError?: string;
  temporaryPasswordExpiresAt?: Date;
  lastCredentialIssuedAt?: Date;
  auditTrail: ApplicationAuditEntry[];
  createdAt: Date;
  updatedAt: Date;
}

const applicationDocumentSchema = new Schema<ApplicationDocument>(
  {
    type: { type: String, enum: DOCTOR_DOCUMENT_TYPES, required: true },
    label: { type: String, required: true, trim: true },
    fileId: { type: Schema.Types.ObjectId, ref: "FileAsset", required: true },
    originalName: { type: String, required: true, trim: true },
    mimeType: { type: String, required: true, trim: true },
    uploadedAt: { type: Date, required: true },
    verificationStatus: {
      type: String,
      enum: ["pending", "verified", "invalid"],
      default: "pending"
    },
    reviewerNote: { type: String, trim: true }
  },
  { _id: false }
);

const auditEntrySchema = new Schema<ApplicationAuditEntry>(
  {
    at: { type: Date, required: true },
    by: { type: Schema.Types.ObjectId, ref: "User" },
    action: { type: String, required: true, trim: true },
    note: { type: String, trim: true },
    metadata: { type: Schema.Types.Mixed }
  },
  { _id: false }
);

const doctorApplicationSchema = new Schema<DoctorApplicationDocument>(
  {
    applicationRef: { type: String, required: true, unique: true, trim: true },
    applicationStatus: { type: Number, default: 1 },
    status: {
      type: String,
      enum: DOCTOR_APPLICATION_STATUSES,
      default: "pending_email_verification",
      index: true
    },
    fullName: { type: String, required: true, trim: true },
    dateOfBirth: { type: Date, required: true },
    gender: { type: String, enum: ["male", "female", "other"], required: true },
    profilePhotoFileId: { type: Schema.Types.ObjectId, ref: "FileAsset" },
    email: { type: String, required: true, trim: true },
    emailNormalized: { type: String, required: true, lowercase: true, trim: true, index: true },
    emailVerifiedAt: { type: Date },
    emailVerificationTokenHash: { type: String, select: false },
    emailVerificationExpiresAt: { type: Date },
    emailVerificationSentAt: { type: Date },
    emailVerificationError: { type: String, trim: true },
    trackingTokenHash: { type: String, select: false },
    mobile: { type: String, required: true, trim: true },
    address: { type: String, required: true, trim: true },
    city: { type: String, required: true, trim: true },
    state: { type: String, required: true, trim: true },
    pinCode: { type: String, required: true, trim: true },
    medicalQualification: { type: String, required: true, trim: true },
    specialization: { type: String, required: true, trim: true },
    yearsOfExperience: { type: Number, required: true, min: 0, max: 80 },
    medicalCouncilName: { type: String, required: true, trim: true },
    medicalRegistrationNumber: { type: String, required: true, trim: true },
    medicalRegistrationYear: { type: Number, required: true, min: 1900, max: 2100 },
    hospitalName: { type: String, required: true, trim: true },
    workplaceAddress: { type: String, required: true, trim: true },
    documents: { type: [applicationDocumentSchema], default: [] },
    declarationAcceptedAt: { type: Date },
    submittedAt: { type: Date },
    reviewedAt: { type: Date },
    reviewedBy: { type: Schema.Types.ObjectId, ref: "User" },
    reviewNotes: { type: String, trim: true },
    correctionMessage: { type: String, trim: true },
    rejectionReason: { type: String, trim: true },
    approvedDoctorId: { type: Schema.Types.ObjectId, ref: "Doctor" },
    approvedUserId: { type: Schema.Types.ObjectId, ref: "User" },
    assignedDoctorCode: { type: String, trim: true },
    credentialDeliveryStatus: {
      type: String,
      enum: ["pending", "sent", "failed", "not_required"],
      default: "not_required"
    },
    credentialEmailSentAt: { type: Date },
    credentialEmailError: { type: String, trim: true },
    temporaryPasswordExpiresAt: { type: Date },
    lastCredentialIssuedAt: { type: Date },
    auditTrail: { type: [auditEntrySchema], default: [] }
  },
  baseSchemaOptions
);

doctorApplicationSchema.index({ createdAt: -1 });
doctorApplicationSchema.index({ submittedAt: -1 });
doctorApplicationSchema.index({ medicalRegistrationNumber: 1, medicalCouncilName: 1 });
doctorApplicationSchema.index({ emailNormalized: 1, status: 1 });
doctorApplicationSchema.index(
  { approvedDoctorId: 1 },
  { unique: true, partialFilterExpression: { approvedDoctorId: { $type: "objectId" } } }
);
doctorApplicationSchema.index(
  { approvedUserId: 1 },
  { unique: true, partialFilterExpression: { approvedUserId: { $type: "objectId" } } }
);
doctorApplicationSchema.index(
  { assignedDoctorCode: 1 },
  { unique: true, partialFilterExpression: { assignedDoctorCode: { $type: "string" } } }
);
// Partial index keeps active application queues fast without indexing closed rows.
doctorApplicationSchema.index(
  { status: 1, applicationStatus: 1 },
  {
    partialFilterExpression: {
      status: { $in: ["submitted", "under_review", "correction_required"] }
    }
  }
);

export const DoctorApplicationModel = model<DoctorApplicationDocument>(
  "DoctorApplication",
  doctorApplicationSchema
);
