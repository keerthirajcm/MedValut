export const DOCTOR_ID_PREFIX = "MV-DOC-";
export const DOCTOR_ID_SEQUENCE_KEY = "doctor_id_sequence";
export const DOCTOR_ID_MIN_WIDTH = 4;

export function formatDoctorId(sequence: number): string {
  if (!Number.isInteger(sequence) || sequence < 1) {
    throw new Error("Doctor ID sequence must be a positive integer.");
  }
  return `${DOCTOR_ID_PREFIX}${String(sequence).padStart(DOCTOR_ID_MIN_WIDTH, "0")}`;
}

export function parseDoctorId(doctorId: string): number | null {
  const match = /^MV-DOC-(\d+)$/.exec(doctorId.trim().toUpperCase());
  if (!match) return null;
  const value = Number.parseInt(match[1], 10);
  return Number.isInteger(value) && value > 0 ? value : null;
}

export function isDoctorIdIdentifier(value: string): boolean {
  return parseDoctorId(value) !== null;
}
