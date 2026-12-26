import { describe, expect, it } from "vitest";
import {
  computeAddendumHash,
  computeAddendumHashV2,
  computeRecordHash,
  computeRecordHashV2,
  stableStringify,
  verifyAddendumHash,
  verifyRecordHash
} from "../src/services/record.service";

const recordInput = {
  patientId: "64b000000000000000000001",
  doctorId: "64b000000000000000000002",
  encounterDate: new Date("2026-12-01T09:30:00.000Z"),
  chiefComplaint: "Chest pain",
  diagnosis: "Stable angina",
  notes: "Reviewed and finalised.",
  vitals: {
    bloodPressure: "120/80",
    heartRate: 72,
    temperatureC: 36.8,
    weightKg: 70,
    heightCm: 175,
    oxygenSaturation: 98
  },
  prevHash: "a".repeat(64)
};

describe("stableStringify", () => {
  it("produces the same output regardless of object key order", () => {
    const first = { b: 2, a: { d: 4, c: 3 } };
    const second = { a: { c: 3, d: 4 }, b: 2 };

    expect(stableStringify(first)).toBe(stableStringify(second));
  });

  it("serializes document-like values through toJSON", () => {
    const subdocument: Record<string, unknown> = {
      bloodPressure: "120/80",
      toJSON: () => ({ bloodPressure: "120/80" })
    };
    subdocument.parent = subdocument;

    expect(stableStringify(subdocument)).toBe(
      stableStringify({ bloodPressure: "120/80" })
    );
  });
});

describe("record hash version 2", () => {
  it("is stable when nested vitals keys are reordered", () => {
    const reorderedVitals = {
      oxygenSaturation: 98,
      heightCm: 175,
      weightKg: 70,
      temperatureC: 36.8,
      heartRate: 72,
      bloodPressure: "120/80"
    };

    expect(
      computeRecordHashV2({ ...recordInput, vitals: reorderedVitals })
    ).toBe(computeRecordHashV2(recordInput));
  });

  it("verifies an untampered record and rejects a changed diagnosis", () => {
    const recordHash = computeRecordHashV2(recordInput);
    const base = {
      hashVersion: 2,
      recordHash,
      ...recordInput
    };

    expect(verifyRecordHash(base)).toBe(true);
    expect(
      verifyRecordHash({ ...base, diagnosis: "Myocardial infarction" })
    ).toBe(false);
  });

  it("still verifies records produced by the legacy hash format", () => {
    const recordHash = computeRecordHash(recordInput);
    const base = {
      hashVersion: 1,
      recordHash,
      ...recordInput
    };

    expect(verifyRecordHash(base)).toBe(true);
    expect(verifyRecordHash({ ...base, notes: "Edited" })).toBe(false);
  });
});

describe("addendum hash chaining", () => {
  it("verifies a v2 addendum and rejects a changed reason", () => {
    const addendumHash = computeAddendumHashV2({
      recordHash: "b".repeat(64),
      reason: "Clarify dosage",
      content: "Use 5 mg once daily.",
      prevAddendumHash: "c".repeat(64)
    });
    const base = {
      hashVersion: 2,
      addendumHash,
      recordHash: "b".repeat(64),
      reason: "Clarify dosage",
      content: "Use 5 mg once daily.",
      prevAddendumHash: "c".repeat(64)
    };

    expect(verifyAddendumHash(base)).toBe(true);
    expect(
      verifyAddendumHash({ ...base, reason: "Change diagnosis" })
    ).toBe(false);
  });

  it("verifies legacy addenda where recordHash held the addendum hash", () => {
    const recordHash = computeAddendumHash({
      recordHash: "b".repeat(64),
      reason: "Clarify dosage",
      content: "Use 5 mg once daily."
    });
    const base = {
      hashVersion: 1,
      recordHash,
      sourceRecordHash: "b".repeat(64),
      reason: "Clarify dosage",
      content: "Use 5 mg once daily."
    };

    expect(verifyAddendumHash(base)).toBe(true);
    expect(
      verifyAddendumHash({ ...base, content: "Use 10 mg once daily." })
    ).toBe(false);
  });
});
