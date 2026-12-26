import type { PatientDocument } from "../models/Patient";
import type { DoctorDocument } from "../models/Doctor";
import type { UserDocument } from "../models/User";

export function serializePatient(patient: PatientDocument) {
  return {
    id: patient._id.toString(),
    patientCode: patient.patientCode,
    fullName: patient.fullName,
    dateOfBirth: patient.dateOfBirth?.toISOString() ?? null,
    sex: patient.sex ?? null,
    bloodGroup: patient.bloodGroup ?? null,
    phone: patient.phone ?? null,
    email: patient.email ?? null,
    address: patient.address ?? null,
    emergencyContactName: patient.emergencyContactName ?? null,
    emergencyContactPhone: patient.emergencyContactPhone ?? null,
    allergies: patient.allergies,
    photoFileId: patient.photoFileId?.toString() ?? null,
    photoUrl: patient.photoFileId
      ? `/api/files/${patient.photoFileId.toString()}`
      : null,
    status: patient.status,
    createdAt: patient.createdAt.toISOString(),
    updatedAt: patient.updatedAt.toISOString()
  };
}

export function serializeDoctor(doctor: DoctorDocument) {
  return {
    id: doctor._id.toString(),
    doctorId: doctor.doctorId ?? null,
    fullName: doctor.fullName,
    specialization: doctor.specialization,
    licenseNumber: doctor.licenseNumber,
    phone: doctor.phone ?? null
  };
}

export function serializeUser(user: UserDocument) {
  return {
    id: user._id.toString(),
    email: user.email,
    name: user.name,
    role: user.role
  };
}
