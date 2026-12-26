import mongoose, { Types, type ClientSession, type HydratedDocument } from "mongoose";
import {
  MedicalRecordModel,
  type MedicalRecordDocument
} from "../models/MedicalRecord";
import { HttpError } from "../utils/httpError";
import { computeRecordHashV2 } from "./record.service";

const MAX_FINALIZE_ATTEMPTS = 5;

function isDuplicateKeyError(error: unknown): boolean {
  return (
    error !== null &&
    typeof error === "object" &&
    "code" in error &&
    (error as { code?: number }).code === 11000
  );
}

/**
 * Transactions require a replica set or a sharded cluster. A standalone local
 * MongoDB instance rejects them, so the caller falls back to the conditional
 * single-document update plus the partial unique chain index.
 */
async function supportsTransactions(): Promise<boolean> {
  const db = mongoose.connection.db;

  if (!db) {
    return false;
  }

  try {
    const hello = (await db.admin().command({ hello: 1 })) as {
      setName?: string;
      msg?: string;
    };

    return Boolean(hello.setName) || hello.msg === "isdbgrid";
  } catch {
    return false;
  }
}

async function finalizeOnce(
  record: HydratedDocument<MedicalRecordDocument>,
  finalizedBy: Types.ObjectId,
  session?: ClientSession
): Promise<HydratedDocument<MedicalRecordDocument>> {
  const previousQuery = MedicalRecordModel.findOne({
    patientId: record.patientId,
    status: "finalized"
  })
    .select("recordHash chainSequence")
    .sort({ chainSequence: -1, finalizedAt: -1, _id: -1 });

  if (session) {
    previousQuery.session(session);
  }

  const previous = await previousQuery.exec();

  let finalizedCount: number | undefined;

  if (!previous?.chainSequence) {
    const countQuery = MedicalRecordModel.countDocuments({
      patientId: record.patientId,
      status: "finalized"
    });

    if (session) {
      countQuery.session(session);
    }

    finalizedCount = await countQuery.exec();
  }

  const chainSequence =
    (previous?.chainSequence ?? finalizedCount ?? 0) + 1;
  const prevHash = previous?.recordHash;
  const recordHash = computeRecordHashV2({
    patientId: record.patientId.toString(),
    doctorId: record.doctorId.toString(),
    encounterDate: record.encounterDate,
    chiefComplaint: record.chiefComplaint,
    diagnosis: record.diagnosis,
    notes: record.notes,
    vitals: record.vitals,
    prevHash
  });
  const finalizedAt = new Date();
  const finalizedFields: Record<string, unknown> = {
    status: "finalized",
    finalizedAt,
    updatedAt: finalizedAt,
    finalizedBy,
    recordHash,
    chainSequence,
    hashVersion: 2
  };

  if (prevHash) {
    finalizedFields.prevHash = prevHash;
  }

  const result = await MedicalRecordModel.collection.updateOne(
    { _id: record._id, status: "draft" },
    { $set: finalizedFields },
    session ? { session } : undefined
  );

  if (result.modifiedCount !== 1) {
    throw new HttpError(409, "This record is already finalized.");
  }

  const reloadQuery = MedicalRecordModel.findById(record._id);

  if (session) {
    reloadQuery.session(session);
  }

  const finalized = await reloadQuery.exec();

  if (!finalized) {
    throw new HttpError(500, "Finalized record could not be reloaded.");
  }

  return finalized;
}

/**
 * Finalizes a draft record atomically. When the deployment supports MongoDB
 * transactions, the chain-head read and the conditional write run in one
 * snapshot transaction. Standalone deployments still get an atomic
 * single-document status compare, and the partial unique index on
 * `{ patientId, chainSequence }` prevents two concurrent finalizations from
 * claiming the same chain position. A duplicate-key failure retries against
 * the new chain head.
 */
export async function finalizeRecordAtomically(
  record: HydratedDocument<MedicalRecordDocument>,
  finalizedBy: Types.ObjectId
): Promise<HydratedDocument<MedicalRecordDocument>> {
  const useTransaction = await supportsTransactions();

  for (let attempt = 0; attempt < MAX_FINALIZE_ATTEMPTS; attempt += 1) {
    const session = useTransaction ? await mongoose.startSession() : null;

    try {
      const finalized = session
        ? await session.withTransaction(
            () => finalizeOnce(record, finalizedBy, session),
            {
              readConcern: { level: "snapshot" },
              writeConcern: { w: "majority" }
            }
          )
        : await finalizeOnce(record, finalizedBy);

      return finalized;
    } catch (error) {
      if (isDuplicateKeyError(error) && attempt < MAX_FINALIZE_ATTEMPTS - 1) {
        continue;
      }

      if (isDuplicateKeyError(error)) {
        throw new HttpError(
          409,
          "Another record was finalized at the same time. Please retry."
        );
      }

      throw error;
    } finally {
      if (session) {
        await session.endSession();
      }
    }
  }

  throw new HttpError(
    409,
    "Another record was finalized at the same time. Please retry."
  );
}
