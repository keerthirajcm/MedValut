import mongoose, { type ClientSession } from "mongoose";
import { CounterModel } from "../models/Counter";
import { DoctorModel } from "../models/Doctor";
import {
  DOCTOR_ID_MIN_WIDTH,
  DOCTOR_ID_PREFIX,
  DOCTOR_ID_SEQUENCE_KEY,
  formatDoctorId,
  parseDoctorId
} from "../utils/doctorId";
import { supportsTransactions } from "../utils/db";

function maxFromDoctors(values: Array<{ doctorId?: string | null; doctorIdSequence?: number | null }>): number {
  let max = 0;
  for (const value of values) {
    if (typeof value.doctorIdSequence === "number" && value.doctorIdSequence > max) {
      max = value.doctorIdSequence;
    }
    const parsed = value.doctorId ? parseDoctorId(value.doctorId) : null;
    if (parsed && parsed > max) max = parsed;
  }
  return max;
}

export async function getDoctorIdState(session?: ClientSession) {
  const counterQuery = CounterModel.findById(DOCTOR_ID_SEQUENCE_KEY);
  const doctorsQuery = DoctorModel.find({
    $or: [{ doctorId: { $exists: true, $ne: null } }, { doctorIdSequence: { $exists: true, $ne: null } }]
  } as any).select("doctorId doctorIdSequence");
  if (session) {
    counterQuery.session(session);
    doctorsQuery.session(session);
  }
  const [counter, doctors] = await Promise.all([counterQuery.exec(), doctorsQuery.exec()]);
  const counterSeq = counter?.seq ?? 0;
  const maxAssigned = maxFromDoctors(doctors);
  return { counterSeq, maxAssigned, next: Math.max(counterSeq, maxAssigned) + 1 };
}

export async function reconcileDoctorIdCounter(session?: ClientSession): Promise<number> {
  const state = await getDoctorIdState(session);
  const target = Math.max(state.counterSeq, state.maxAssigned);
  const update = CounterModel.findByIdAndUpdate(
    DOCTOR_ID_SEQUENCE_KEY,
    { $max: { seq: target } },
    { returnDocument: "after", upsert: true, setDefaultsOnInsert: true }
  );
  if (session) update.session(session);
  const counter = await update.exec();
  return counter?.seq ?? target;
}

export async function reserveNextDoctorId(session: ClientSession): Promise<{ doctorId: string; sequence: number }> {
  await reconcileDoctorIdCounter(session);
  const updated = await CounterModel.findByIdAndUpdate(
    DOCTOR_ID_SEQUENCE_KEY,
    { $inc: { seq: 1 } },
    { returnDocument: "after", upsert: true, setDefaultsOnInsert: true, session }
  ).exec();
  const sequence = updated?.seq;
  if (!sequence || sequence < 1) {
    throw new Error("Unable to reserve a doctor ID sequence.");
  }
  return { doctorId: formatDoctorId(sequence), sequence };
}

export async function backfillLegacyDoctorIds(): Promise<{
  updated: number;
  startingSequence: number;
  nextSequence: number;
}> {
  const useTransaction = await supportsTransactions();
  const session = useTransaction ? await mongoose.startSession() : null;
  try {
    const run = async (activeSession?: ClientSession) => {
      await reconcileDoctorIdCounter(activeSession);
      const state = await getDoctorIdState(activeSession);
      let sequence = Math.max(state.counterSeq, state.maxAssigned);
      const query = DoctorModel.find({}).sort({ createdAt: 1, _id: 1 });
      if (activeSession) query.session(activeSession);
      const doctors = await query.exec();
      let updated = 0;
      for (const doctor of doctors) {
        const existing = (doctor as any).doctorId as string | undefined;
        const parsed = existing ? parseDoctorId(existing) : null;
        if (parsed) {
          if ((doctor as any).doctorIdSequence !== parsed) {
            (doctor as any).doctorIdSequence = parsed;
            await doctor.save(activeSession ? { session: activeSession } : undefined);
            updated += 1;
          }
          if (parsed > sequence) sequence = parsed;
          continue;
        }

        // Preserve a legacy MV-DOC license number as the permanent Doctor ID when
        // no doctorId was assigned yet (migration-safe for existing installs).
        const legacyLicense = parseDoctorId((doctor as any).licenseNumber || "");
        if (!existing && legacyLicense) {
          (doctor as any).doctorId = formatDoctorId(legacyLicense);
          (doctor as any).doctorIdSequence = legacyLicense;
          await doctor.save(activeSession ? { session: activeSession } : undefined);
          updated += 1;
          if (legacyLicense > sequence) sequence = legacyLicense;
          continue;
        }

        if (!existing) {
          sequence += 1;
          (doctor as any).doctorId = formatDoctorId(sequence);
          (doctor as any).doctorIdSequence = sequence;
          await doctor.save(activeSession ? { session: activeSession } : undefined);
          updated += 1;
        }
      }
      const update = CounterModel.findByIdAndUpdate(
        DOCTOR_ID_SEQUENCE_KEY,
        { $max: { seq: sequence } },
        { returnDocument: "after", upsert: true, setDefaultsOnInsert: true }
      );
      if (activeSession) update.session(activeSession);
      await update.exec();
      return {
        updated,
        startingSequence: state.maxAssigned,
        nextSequence: sequence + 1
      };
    };

    if (session) {
      let result: { updated: number; startingSequence: number; nextSequence: number } | undefined;
      await session.withTransaction(async () => {
        result = await run(session);
      });
      if (!result) {
        throw new Error("Doctor ID reconciliation transaction did not return a result.");
      }
      return result;
    }

    return await run(undefined);
  } finally {
    if (session) await session.endSession();
  }
}

export function formatDoctorIdExample(sequence: number): string {
  return formatDoctorId(sequence);
}

export const doctorIdConfig = {
  prefix: DOCTOR_ID_PREFIX,
  sequenceKey: DOCTOR_ID_SEQUENCE_KEY,
  minWidth: DOCTOR_ID_MIN_WIDTH
};
