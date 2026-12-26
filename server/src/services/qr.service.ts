import QRCode from "qrcode";
import type { Types } from "mongoose";
import { QrTokenModel, type QrTokenDocument } from "../models/QrToken";
import { PatientModel } from "../models/Patient";
import { env } from "../config/env";
import { HttpError } from "../utils/httpError";
import { hmacSha256Base64Url, sha256 } from "../utils/crypto";

const QR_PREFIX = "mvh2_";
const QR_DOMAIN = "medvault:qr:v1";
// Accepts both the legacy random format (mvh1_) and the derived format (mvh2_)
// so cards printed before the persistence change keep working until rotated.
const QR_PATTERN = /^mvh[12]_[A-Za-z0-9_-]{40,64}$/;

export interface IssuedQrToken {
  qrToken: QrTokenDocument;
  /**
   * PNG data URL for the raw token. This is held only for the lifetime of the
   * HTTP response and is never written to MongoDB or to disk.
   */
  qrImage: string;
}

export function deriveQrToken(
  patientId: string,
  tokenVersion: number
): string {
  return `${QR_PREFIX}${hmacSha256Base64Url(
    env.qrTokenSecret,
    `${QR_DOMAIN}:${patientId}:${tokenVersion}`
  )}`;
}

async function renderQrImage(token: string): Promise<string> {
  return QRCode.toDataURL(token, {
    errorCorrectionLevel: "M",
    margin: 2,
    width: 512,
    color: { dark: "#081a2f", light: "#ffffff" }
  });
}

function isDuplicateKey(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { code?: number }).code === 11000
  );
}

async function revokeActiveTokens(
  patientId: Types.ObjectId,
  userId?: string,
  belowVersion?: number
): Promise<number> {
  const filter: {
    patientId: Types.ObjectId;
    status: "active";
    tokenVersion?: { $lt: number };
  } = {
    patientId,
    status: "active"
  };

  // Rotation must never revoke a newer token produced by a concurrent rotation.
  // Revocation keeps the unfiltered form so no active card survives.
  if (typeof belowVersion === "number") {
    filter.tokenVersion = { $lt: belowVersion };
  }

  const update: Record<string, unknown> = {
    status: "revoked",
    revokedAt: new Date()
  };

  // Migration/admin maintenance may revoke without an acting user. Only attach
  // `revokedBy` when it is a real ObjectId reference, otherwise Mongoose casts
  // the placeholder to an ObjectId and fails.
  if (userId && /^[a-f0-9]{24}$/i.test(userId)) {
    update.revokedBy = userId;
  }

  const result = await QrTokenModel.updateMany(filter, update).exec();

  return result.modifiedCount;
}

/**
 * Inserts the derived token row, tolerating concurrent requests that insert the
 * same or a newer token first. The database enforces one active token per
 * patient and a unique token hash.
 *
 * Concurrency rules:
 * - Same token already active  -> reuse it (idempotent retrieval / lost race).
 * - Newer version already active -> return it; the newer rotation won.
 * - Older active row exists -> revoke only rows below our version, then retry.
 * - Same version but different hash -> a real conflict (e.g. a changed secret);
 *   never hide it by returning an unrelated token.
 */
async function reconcileDerivedToken(input: {
  patientId: Types.ObjectId;
  tokenHash: string;
  tokenPrefix: string;
  tokenVersion: number;
  rotate: boolean;
}): Promise<QrTokenDocument> {
  const maxAttempts = 6;

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    try {
      return await QrTokenModel.create({
        patientId: input.patientId,
        tokenHash: input.tokenHash,
        tokenPrefix: input.tokenPrefix,
        tokenVersion: input.tokenVersion,
        scheme: "hmac-sha256",
        status: "active",
        issuedAt: new Date(),
        rotatedAt:
          input.rotate && input.tokenVersion > 1 ? new Date() : undefined
      });
    } catch (error) {
      if (!isDuplicateKey(error)) {
        throw error;
      }

      const [byHash, active] = await Promise.all([
        QrTokenModel.findOne({ tokenHash: input.tokenHash }).exec(),
        QrTokenModel.findOne({
          patientId: input.patientId,
          status: "active"
        }).exec()
      ]);

      if (byHash && byHash.status === "active") {
        return byHash;
      }

      if (active && active.tokenVersion > input.tokenVersion) {
        // A concurrent rotation advanced further; its token is the current one.
        return active;
      }

      if (active && active.tokenVersion < input.tokenVersion) {
        await revokeActiveTokens(
          input.patientId,
          undefined,
          input.tokenVersion
        );
        continue;
      }

      if (active?.scheme === "random") {
        throw new HttpError(
          409,
          "This identity card was issued in an older QR format and must be reissued once by the patient's doctor or an administrator."
        );
      }
    }
  }

  throw new HttpError(
    409,
    "The identity card could not be issued because a conflicting QR record exists. Please try again, or ask the patient's doctor or an administrator to reissue the card."
  );
}

/**
 * Returns the patient's active QR token, deriving it deterministically from the
 * patient id and a patient-scoped token version. The raw token is never stored:
 * only its SHA-256 hash and a short prefix are persisted.
 *
 * Retrieval (`rotate: false`) is idempotent, so refreshing the page or signing
 * out and back in shows the same QR code. Explicit rotation and revocation bump
 * the patient's token version and revoke active rows, which permanently
 * invalidates previously printed tokens.
 */
export async function issueQrToken(
  patientId: Types.ObjectId,
  userId?: string,
  options: { rotate?: boolean } = {}
): Promise<IssuedQrToken> {
  const rotate = options.rotate !== false;
  const patient = await PatientModel.findById(patientId)
    .select("qrTokenVersion")
    .exec();

  if (!patient) {
    throw new HttpError(404, "Patient not found.");
  }

  if (rotate) {
    // Rotation advances the patient-scoped version and revokes the previous
    // active row before issuing the new derived token.
    const updated = await PatientModel.findByIdAndUpdate(
      patientId,
      { $inc: { qrTokenVersion: 1 } },
      { new: true }
    ).exec();

    if (!updated) {
      throw new HttpError(404, "Patient not found.");
    }

    const version = updated.qrTokenVersion ?? 0;
    await revokeActiveTokens(patientId, userId, version);

    const token = deriveQrToken(patientId.toString(), version);
    const qrToken = await reconcileDerivedToken({
      patientId,
      tokenHash: sha256(token),
      tokenPrefix: token.slice(0, 13),
      tokenVersion: version,
      rotate: true
    });

    return {
      qrToken,
      qrImage: await renderQrImage(
        deriveQrToken(patientId.toString(), qrToken.tokenVersion)
      )
    };
  }

  const version = patient.qrTokenVersion ?? 0;
  const token = deriveQrToken(patientId.toString(), version);
  const tokenHash = sha256(token);

  // Retrieval must reuse the active card. It must never create a second active
  // token or rotate an existing one.
  const active = await QrTokenModel.findOne({
    patientId,
    status: "active"
  }).exec();

  if (active) {
    if (active.tokenHash === tokenHash) {
      return {
        qrToken: active,
        qrImage: await renderQrImage(
          deriveQrToken(
            patientId.toString(),
            active.tokenVersion ?? version
          )
        )
      };
    }

    // A legacy random token cannot be re-derived because only its hash was
    // stored. A derived token for another version/secret means the card is
    // stale. In both cases, creating another derived row would duplicate the
    // active card, so fail with an actionable message instead.
    if (active.scheme !== "hmac-sha256") {
      throw new HttpError(
        409,
        "This identity card was issued in an older QR format and must be reissued once by the patient's doctor or an administrator."
      );
    }

    throw new HttpError(
      409,
      "This identity card is out of date and must be reissued by the patient's doctor or an administrator."
    );
  }

  const qrToken = await reconcileDerivedToken({
    patientId,
    tokenHash,
    tokenPrefix: token.slice(0, 13),
    tokenVersion: version,
    rotate: false
  });

  return {
    qrToken,
    qrImage: await renderQrImage(
      deriveQrToken(patientId.toString(), qrToken.tokenVersion)
    )
  };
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

/**
 * Revokes every active token for a patient and advances the patient's QR
 * version. Advancing the version is what prevents a later retrieval from
 * re-deriving and reissuing the exact token that was just revoked.
 *
 * No raw token is written to logs or returned to the caller; only the number of
 * revoked rows is reported.
 */
export async function revokeQrTokens(
  patientId: Types.ObjectId,
  userId: string
): Promise<number> {
  await PatientModel.updateOne(
    { _id: patientId },
    { $inc: { qrTokenVersion: 1 } }
  ).exec();

  return revokeActiveTokens(patientId, userId);
}

/**
 * Returns token metadata for a patient without exposing raw token material.
 */
export async function listQrTokens(patientId: Types.ObjectId) {
  return QrTokenModel.find({ patientId })
    .select("-tokenHash")
    .sort({ issuedAt: -1 })
    .exec();
}

export function accessGrantExpiry(): Date {
  return new Date(Date.now() + env.accessGrantMinutes * 60 * 1000);
}
