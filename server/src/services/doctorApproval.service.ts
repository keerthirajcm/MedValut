import mongoose from "mongoose";
import { DoctorApplicationModel } from "../models/DoctorApplication";
import { DoctorModel } from "../models/Doctor";
import { UserModel } from "../models/User";
import { HttpError } from "../utils/httpError";
import { generateTemporaryPassword, hashPassword } from "../utils/crypto";
import { isDuplicateKeyError, supportsTransactions } from "../utils/db";
import { reserveNextDoctorId, reconcileDoctorIdCounter } from "./doctorId.service";

export interface ApprovalResult {
  application: any;
  doctor: any;
  user: any;
  doctorId: string;
  temporaryPassword: string;
  temporaryPasswordExpiresAt: Date;
}

export async function approveDoctorApplication(input: {
  applicationId: string;
  adminUserId: string;
  notes?: string;
}): Promise<ApprovalResult> {
  const useTransaction = await supportsTransactions();
  if (!useTransaction) {
    throw new HttpError(
      503,
      "Doctor approval requires MongoDB transactions (replica set). Configure MongoDB as a replica set before approving applications."
    );
  }

  const session = await mongoose.startSession();
  try {
    let result: ApprovalResult | null = null;
    await session.withTransaction(async () => {
      const application = await DoctorApplicationModel.findById(input.applicationId).session(session).exec();
      if (!application) throw new HttpError(404, "Doctor application not found.");
      if (application.status === "approved") {
        throw new HttpError(409, "This application has already been approved.");
      }
      if (!["submitted", "under_review", "correction_required"].includes(application.status)) {
        throw new HttpError(409, `Application cannot be approved from status \"${application.status}\".`);
      }
      if (!application.emailVerifiedAt) {
        throw new HttpError(400, "Applicant email must be verified before approval.");
      }
      if (!application.declarationAcceptedAt) {
        throw new HttpError(400, "Declaration must be accepted before approval.");
      }

      const requiredTypes = [
        "medical_degree",
        "medical_council_registration",
        "government_id",
        "profile_photo"
      ];
      const docs = application.documents || [];
      for (const type of requiredTypes) {
        const doc = docs.find((d: any) => d.type === type);
        if (!doc) throw new HttpError(400, `Required document missing: ${type}.`);
        if (doc.verificationStatus !== "verified") {
          throw new HttpError(400, `Required document must be verified before approval: ${type}.`);
        }
      }

      const existingUser = await UserModel.findOne({ email: application.emailNormalized }).session(session).exec();
      if (existingUser) {
        // If this is a previously approved same application/user link, block duplicate.
        throw new HttpError(409, "A user account with this email already exists.");
      }

      const existingDoctor = await DoctorModel.findOne({ licenseNumber: application.medicalRegistrationNumber }).session(session).exec();
      if (existingDoctor) {
        throw new HttpError(409, "A doctor with this medical registration number already exists.");
      }

      const { doctorId, sequence } = await reserveNextDoctorId(session);
      const temporaryPassword = generateTemporaryPassword(20);
      const temporaryPasswordExpiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
      const passwordHash = await hashPassword(temporaryPassword);

      const [user] = await UserModel.create([
        {
          email: application.emailNormalized,
          passwordHash,
          name: application.fullName,
          role: "doctor",
          status: "active",
          tokenVersion: 0,
          mustChangePassword: true,
          passwordExpiresAt: temporaryPasswordExpiresAt,
          approvedAt: new Date(),
          approvedBy: input.adminUserId
        }
      ], { session });

      const [doctor] = await DoctorModel.create([
        {
          userId: user._id,
          doctorId,
          doctorIdSequence: sequence,
          fullName: application.fullName,
          specialization: application.specialization,
          licenseNumber: application.medicalRegistrationNumber,
          phone: application.mobile,
          applicationId: application._id,
          verifiedDocumentIds: docs
            .filter((doc: any) => doc.verificationStatus === "verified")
            .map((doc: any) => doc.fileId),
          approvedAt: new Date(),
          approvedBy: input.adminUserId
        }
      ], { session });

      application.status = "approved";
      application.reviewedAt = new Date();
      application.reviewedBy = new mongoose.Types.ObjectId(input.adminUserId) as any;
      application.reviewNotes = input.notes?.trim() || application.reviewNotes;
      application.approvedDoctorId = doctor._id as any;
      application.approvedUserId = user._id as any;
      application.assignedDoctorCode = doctorId;
      application.credentialDeliveryStatus = "pending";
      application.temporaryPasswordExpiresAt = temporaryPasswordExpiresAt;
      application.lastCredentialIssuedAt = new Date();
      application.auditTrail = [
        ...(application.auditTrail || []),
        {
          at: new Date(),
          by: new mongoose.Types.ObjectId(input.adminUserId) as any,
          action: "approved",
          note: input.notes?.trim() || undefined,
          metadata: { doctorId }
        }
      ];
      await application.save({ session });

      // Also write to audit log collection inside transaction.
      const { AuditLogModel } = await import("../models/AuditLog.js");
      await AuditLogModel.create([
        {
          actorId: new mongoose.Types.ObjectId(input.adminUserId),
          actorRole: "admin",
          action: "doctor_application.approved",
          resourceType: "doctor_application",
          resourceId: application._id,
          metadata: {
            applicationRef: application.applicationRef,
            doctorId,
            doctorUserId: user._id.toString(),
            doctorProfileId: doctor._id.toString()
          }
        }
      ], { session });

      result = {
        application,
        doctor,
        user,
        doctorId,
        temporaryPassword,
        temporaryPasswordExpiresAt
      };
    }, {
      readConcern: { level: "snapshot" },
      writeConcern: { w: "majority" }
    });

    if (!result) throw new Error("Approval transaction did not return a result.");
    return result;
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      throw new HttpError(409, "Approval conflict: duplicate account, application, or doctor ID. Please retry.");
    }
    throw error;
  } finally {
    await session.endSession();
  }
}

export async function ensureDoctorIdCounterReconciled(): Promise<number> {
  const useTransaction = await supportsTransactions();
  if (!useTransaction) {
    // Reconcile without a transaction where possible. This maintenance step
    // only raises the counter to the highest already-assigned ID; the approval
    // path itself still refuses to run without transaction support.
    console.warn(
      "[doctor-ids] MongoDB transactions are unavailable. Doctor approvals are disabled until the server runs as a replica set or sharded cluster."
    );
    return reconcileDoctorIdCounter();
  }

  const session = await mongoose.startSession();
  try {
    let sequence = 0;
    await session.withTransaction(async () => {
      sequence = await reconcileDoctorIdCounter(session);
    });
    return sequence;
  } finally {
    await session.endSession();
  }
}
