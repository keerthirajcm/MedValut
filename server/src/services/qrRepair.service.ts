import { PatientModel } from "../models/Patient";
import { QrTokenModel } from "../models/QrToken";
import { sha256 } from "../utils/crypto";
import { deriveQrToken } from "./qr.service";

export interface QrRepairSummary {
  scannedPatients: number;
  repairedPatients: number;
  unchangedPatients: number;
  revokedRows: number;
  issuedRows: number;
  errors: Array<{ patientId: string; message: string }>;
  indexSync: "ok" | "failed";
  indexSyncError?: string;
}

/**
 * Controlled, idempotent repair for QR records created before the derived-token
 * scheme and the one-active-token-per-patient rule.
 *
 * For each patient it:
 * - leaves a single, current, HMAC-derived active token untouched;
 * - revokes (never deletes) legacy/duplicate/stale active rows;
 * - advances the patient's token version and issues exactly one new derived row.
 *
 * The raw token is derived in memory only. It is never logged or persisted.
 */
export async function repairQrTokens(): Promise<QrRepairSummary> {
  const summary: QrRepairSummary = {
    scannedPatients: 0,
    repairedPatients: 0,
    unchangedPatients: 0,
    revokedRows: 0,
    issuedRows: 0,
    errors: [],
    indexSync: "ok"
  };

  const cursor = PatientModel.find({})
    .select("_id qrTokenVersion")
    .cursor();

  for await (const patient of cursor) {
    summary.scannedPatients += 1;
    const patientId = patient._id;

    try {
      const active = await QrTokenModel.find({
        patientId,
        status: "active"
      })
        .sort({ issuedAt: 1, _id: 1 })
        .exec();

      if (active.length === 0) {
        summary.unchangedPatients += 1;
        continue;
      }

      const version = patient.qrTokenVersion ?? 0;
      const expectedToken = deriveQrToken(patientId.toString(), version);
      const expectedHash = sha256(expectedToken);

      const healthy =
        active.length === 1 &&
        active[0].scheme === "hmac-sha256" &&
        active[0].tokenVersion === version &&
        active[0].tokenHash === expectedHash;

      if (healthy) {
        summary.unchangedPatients += 1;
        continue;
      }

      // Advance past every version ever issued for this patient, including
      // revoked rows. Reusing an old version would collide with the unique
      // token hash of the revoked row.
      const newestRow = await QrTokenModel.findOne({ patientId })
        .sort({ tokenVersion: -1 })
        .select("tokenVersion")
        .lean()
        .exec();
      const nextVersion = Math.max(version, newestRow?.tokenVersion ?? 0) + 1;

      await PatientModel.updateOne(
        { _id: patientId },
        { $set: { qrTokenVersion: nextVersion } }
      ).exec();

      const revoked = await QrTokenModel.updateMany(
        { patientId, status: "active" },
        {
          $set: {
            status: "revoked",
            revokedAt: new Date(),
            rotatedAt: new Date()
          }
        }
      ).exec();
      summary.revokedRows += revoked.modifiedCount;

      const token = deriveQrToken(patientId.toString(), nextVersion);

      await QrTokenModel.create({
        patientId,
        tokenHash: sha256(token),
        tokenPrefix: token.slice(0, 13),
        tokenVersion: nextVersion,
        scheme: "hmac-sha256",
        status: "active",
        issuedAt: new Date(),
        rotatedAt: nextVersion > 1 ? new Date() : undefined
      });

      summary.issuedRows += 1;
      summary.repairedPatients += 1;
    } catch (error) {
      summary.errors.push({
        patientId: patientId.toString(),
        message: error instanceof Error ? error.message : String(error)
      });
    }
  }

  // Align the live indexes with the model: unique partial index on active rows.
  // This is safe only after the loop has removed legacy duplicates above.
  try {
    await QrTokenModel.syncIndexes();
  } catch (error) {
    summary.indexSync = "failed";
    summary.indexSyncError =
      error instanceof Error ? error.message : String(error);
  }

  return summary;
}
