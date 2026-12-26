import QRCode from "qrcode";
import type { Types } from "mongoose";
import { QrTokenModel, type QrTokenDocument } from "../models/QrToken";
import { PatientModel } from "../models/Patient";
import { env } from "../config/env";
import { HttpError } from "../utils/httpError";
import { createOpaqueToken, sha256 } from "../utils/crypto";

const QR_PREFIX = "mvh1_";
const QR_PATTERN = /^mvh1_[A-Za-z0-9_-]{40,64}$/;

export interface IssuedQrToken {
  qrToken: QrTokenDocument;
  /**
   * PNG data URL for the raw token. This is held only for the lifetime of the
   * HTTP response and is never written to MongoDB or to disk.
   */
  qrImage: string;
}

/**
 * Issues a new opaque QR token. Tokens do not expire automatically; they stay
 * valid until they are revoked or replaced by a newer token for the patient.
 * Only the SHA-256 hash of the token is persisted.
 */
export async function issueQrToken(
  patientId: Types.ObjectId,
  userId: string
): Promise<IssuedQrToken> {
  await QrTokenModel.updateMany(
    { patientId, status: "active" },
    {
      status: "revoked",
      revokedAt: new Date(),
      revokedBy: userId
    }
  ).exec();

  const token = createOpaqueToken(QR_PREFIX);
  const tokenHash = sha256(token);

  // Generated on demand for this response only. The image contains the raw
  // token, so it must never be persisted or cached.
  const qrImage = await QRCode.toDataURL(token, {
    errorCorrectionLevel: "M",
    margin: 2,
    width: 512,
    color: { dark: "#081a2f", light: "#ffffff" }
  });

  const qrToken = await QrTokenModel.create({
    patientId,
    tokenHash,
    tokenPrefix: token.slice(0, 13),
    status: "active",
    issuedAt: new Date()
  });

  return { qrToken, qrImage };
}

export async function verifyQrToken(
  rawToken: string
): Promise<{ qrToken: QrTokenDocument; patientId: Types.ObjectId }> {
  const token = rawToken.trim();

  if (!QR_PATTERN.test(token)) {
    throw new HttpError(
      400,
      "This QR code is not valid or is no longer active."
    );
  }

  const qrToken = await QrTokenModel.findOne({
    tokenHash: sha256(token),
    status: "active"
  }).exec();

  if (!qrToken) {
    throw new HttpError(
      400,
      "This QR code is not valid or is no longer active."
    );
  }

  const patient = await PatientModel.findById(qrToken.patientId).exec();

  if (!patient || patient.status !== "active") {
    throw new HttpError(
      400,
      "This QR code is not valid or is no longer active."
    );
  }

  return { qrToken, patientId: patient._id };
}

export function accessGrantExpiry(): Date {
  return new Date(Date.now() + env.accessGrantMinutes * 60 * 1000);
}
