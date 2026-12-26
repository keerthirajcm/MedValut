import type { HydratedDocument, Types } from "mongoose";
import { MedicalRecordAddendumModel } from "../models/MedicalRecordAddendum";
import {
  MedicalRecordModel,
  type MedicalRecordDocument
} from "../models/MedicalRecord";
import { verifyAddendumHash, verifyRecordHash } from "./record.service";

export interface RecordChainCheck {
  recordId: string;
  chainSequence: number | null;
  hashValid: boolean;
  linkValid: boolean;
}

export interface AddendumChainCheck {
  addendumId: string;
  chainSequence: number | null;
  hashValid: boolean;
  linkValid: boolean;
}

export interface ChainVerification {
  recordId: string;
  valid: boolean;
  recordChecks: RecordChainCheck[];
  addendumChecks: AddendumChainCheck[];
}

/**
 * Orders chained rows by their explicit sequence. Rows created before
 * `chainSequence` was introduced fall back to their timestamp so legacy data
 * remains verifiable.
 */
function sortByChain<
  T extends { chainSequence?: number; _id: Types.ObjectId }
>(items: T[], fallback: (first: T, second: T) => number): T[] {
  return items.sort((first, second) => {
    if (
      first.chainSequence !== undefined &&
      second.chainSequence !== undefined
    ) {
      return first.chainSequence - second.chainSequence;
    }

    if (first.chainSequence !== undefined) {
      return 1;
    }

    if (second.chainSequence !== undefined) {
      return -1;
    }

    return fallback(first, second);
  });
}

/**
 * Recomputes the per-patient record hash chain up to `target` and verifies the
 * target record's addenda. Read-only: callers are responsible for access
 * checks and auditing.
 */
export async function verifyRecordChain(
  target: HydratedDocument<MedicalRecordDocument>
): Promise<ChainVerification> {
  const [storedChain, storedAddenda] = await Promise.all([
    MedicalRecordModel.find({
      patientId: target.patientId,
      status: "finalized"
    }).exec(),
    MedicalRecordAddendumModel.find({ recordId: target._id }).exec()
  ]);

  const chain = sortByChain(
    storedChain,
    (first, second) =>
      (first.finalizedAt?.getTime() ?? 0) -
        (second.finalizedAt?.getTime() ?? 0) ||
      first._id.toString().localeCompare(second._id.toString())
  );
  const addenda = sortByChain(
    storedAddenda,
    (first, second) =>
      first.createdAt.getTime() - second.createdAt.getTime() ||
      first._id.toString().localeCompare(second._id.toString())
  );

  const targetIndex = chain.findIndex(
    (item) => item._id.toString() === target._id.toString()
  );
  const relevantChain =
    targetIndex === -1 ? [] : chain.slice(0, targetIndex + 1);

  let previousHash: string | undefined;
  const recordChecks = relevantChain.map((item) => {
    const hashValid = verifyRecordHash({
      hashVersion: item.hashVersion,
      recordHash: item.recordHash,
      patientId: item.patientId.toString(),
      doctorId: item.doctorId.toString(),
      encounterDate: item.encounterDate,
      chiefComplaint: item.chiefComplaint,
      diagnosis: item.diagnosis,
      notes: item.notes,
      vitals: item.vitals,
      prevHash: item.prevHash
    });
    const linkValid = (item.prevHash ?? undefined) === previousHash;

    previousHash = item.recordHash;

    return {
      recordId: item._id.toString(),
      chainSequence: item.chainSequence ?? null,
      hashValid,
      linkValid
    };
  });

  let previousAddendumHash: string | undefined;
  const addendumChecks = addenda.map((item) => {
    const hashValid = verifyAddendumHash({
      hashVersion: item.hashVersion,
      addendumHash: item.addendumHash,
      recordHash: item.recordHash,
      sourceRecordHash: target.recordHash,
      reason: item.reason,
      content: item.content,
      prevAddendumHash: item.prevAddendumHash
    });
    // Legacy addenda were hashed against the record only, so they have no
    // previous-addendum link to verify.
    const linkValid =
      (item.hashVersion ?? 1) < 2 ||
      (item.prevAddendumHash ?? undefined) === previousAddendumHash;

    previousAddendumHash = item.addendumHash ?? item.recordHash;

    return {
      addendumId: item._id.toString(),
      chainSequence: item.chainSequence ?? null,
      hashValid,
      linkValid
    };
  });

  const valid =
    targetIndex !== -1 &&
    recordChecks.every((check) => check.hashValid && check.linkValid) &&
    addendumChecks.every((check) => check.hashValid && check.linkValid);

  return {
    recordId: target._id.toString(),
    valid,
    recordChecks,
    addendumChecks
  };
}
