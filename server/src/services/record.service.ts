import { createHash } from "node:crypto";
import type { Vitals } from "../models/MedicalRecord";

export interface RecordHashInput {
  patientId: string;
  doctorId: string;
  encounterDate: Date;
  chiefComplaint?: string;
  diagnosis: string;
  notes?: string;
  vitals?: Vitals;
  prevHash?: string;
}

export interface AddendumHashInput {
  recordHash: string;
  reason: string;
  content: string;
  prevAddendumHash?: string;
}

/**
 * Deterministic JSON used by version 2 hashes. Object keys are sorted at every
 * depth so reordering a nested object cannot change the resulting hash.
 */
export function stableStringify(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value) ?? "null";
  }

  // Mongoose subdocuments keep internal parent references that are circular.
  // `toJSON` returns the plain clinical fields, matching how the legacy hash
  // serialized them.
  const documentLike = value as { toJSON?: () => unknown };

  if (typeof documentLike.toJSON === "function") {
    const plain = documentLike.toJSON();

    if (plain !== value) {
      return stableStringify(plain);
    }
  }

  if (Array.isArray(value)) {
    return `[${value.map((item) => stableStringify(item)).join(",")}]`;
  }

  const object = value as Record<string, unknown>;

  return `{${Object.keys(object)
    .sort()
    .map(
      (key) =>
        `${JSON.stringify(key)}:${stableStringify(object[key] as unknown)}`
    )
    .join(",")}}`;
}

function digest(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

/**
 * Original hash format kept so records finalized before hashVersion 2 remain
 * verifiable.
 */
export function computeRecordHash(input: RecordHashInput): string {
  const canonical = JSON.stringify({
    patientId: input.patientId,
    doctorId: input.doctorId,
    encounterDate: input.encounterDate.toISOString(),
    chiefComplaint: input.chiefComplaint ?? "",
    diagnosis: input.diagnosis,
    notes: input.notes ?? "",
    vitals: input.vitals ?? {},
    prevHash: input.prevHash ?? ""
  });

  return digest(canonical);
}

export function computeRecordHashV2(input: RecordHashInput): string {
  return digest(
    stableStringify({
      patientId: input.patientId,
      doctorId: input.doctorId,
      encounterDate: input.encounterDate.toISOString(),
      chiefComplaint: input.chiefComplaint ?? "",
      diagnosis: input.diagnosis,
      notes: input.notes ?? "",
      vitals: input.vitals ?? {},
      prevHash: input.prevHash ?? ""
    })
  );
}

export function computeAddendumHash(input: AddendumHashInput): string {
  return digest(
    JSON.stringify({
      recordHash: input.recordHash,
      reason: input.reason,
      content: input.content
    })
  );
}

export function computeAddendumHashV2(input: AddendumHashInput): string {
  return digest(
    stableStringify({
      recordHash: input.recordHash,
      reason: input.reason,
      content: input.content,
      prevAddendumHash: input.prevAddendumHash ?? ""
    })
  );
}

export function verifyRecordHash(input: {
  hashVersion?: number;
  recordHash?: string;
  patientId: string;
  doctorId: string;
  encounterDate: Date;
  chiefComplaint?: string;
  diagnosis: string;
  notes?: string;
  vitals?: Vitals;
  prevHash?: string;
}): boolean {
  if (!input.recordHash) {
    return false;
  }

  const hashInput: RecordHashInput = {
    patientId: input.patientId,
    doctorId: input.doctorId,
    encounterDate: input.encounterDate,
    chiefComplaint: input.chiefComplaint,
    diagnosis: input.diagnosis,
    notes: input.notes,
    vitals: input.vitals,
    prevHash: input.prevHash
  };

  const expected =
    (input.hashVersion ?? 1) >= 2
      ? computeRecordHashV2(hashInput)
      : computeRecordHash(hashInput);

  return expected === input.recordHash;
}

export function verifyAddendumHash(input: {
  hashVersion?: number;
  addendumHash?: string;
  /** Stored hash field; legacy rows used this field for the addendum hash. */
  recordHash: string;
  /** Finalized record hash used as the addendum's source hash. */
  sourceRecordHash?: string;
  reason: string;
  content: string;
  prevAddendumHash?: string;
}): boolean {
  const sourceRecordHash = input.sourceRecordHash ?? input.recordHash;
  const hashInput: AddendumHashInput = {
    recordHash: sourceRecordHash,
    reason: input.reason,
    content: input.content,
    prevAddendumHash: input.prevAddendumHash
  };

  if ((input.hashVersion ?? 1) >= 2) {
    return (
      Boolean(input.addendumHash) &&
      computeAddendumHashV2(hashInput) === input.addendumHash
    );
  }

  // Legacy addenda stored the computed addendum hash in recordHash.
  return computeAddendumHash(hashInput) === input.recordHash;
}
