export type UserRole = "doctor" | "admin" | "patient";

export interface User {
  id: string;
  email: string;
  name: string;
  role: UserRole;
}

export interface DoctorProfile {
  id: string;
  fullName: string;
  specialization: string;
  licenseNumber: string;
  phone?: string | null;
}

export interface Session {
  user: User;
  doctor: DoctorProfile | null;
  patient: Patient | null;
}

export interface AuthUser extends User {
  doctor: DoctorProfile | null;
  patient: Patient | null;
}

export type BloodGroup =
  | "A+"
  | "A-"
  | "B+"
  | "B-"
  | "AB+"
  | "AB-"
  | "O+"
  | "O-";

export interface Patient {
  id: string;
  patientCode: string;
  fullName: string;
  dateOfBirth: string | null;
  sex: "male" | "female" | "other" | null;
  bloodGroup: BloodGroup | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  emergencyContactName: string | null;
  emergencyContactPhone: string | null;
  allergies: string[];
  photoFileId: string | null;
  status: "active" | "inactive";
  createdAt: string;
  updatedAt: string;
}

export interface PatientSummary {
  id: string;
  fullName: string;
  patientCode: string;
  bloodGroup: BloodGroup | null;
  dateOfBirth: string | null;
  photoFileId?: string | null;
  sex?: Patient["sex"];
}

export interface DoctorRef {
  id: string;
  fullName: string;
  specialization: string;
  licenseNumber?: string;
}

export type Ref<T> = string | T;

export interface Vitals {
  bloodPressure?: string;
  heartRate?: number;
  temperatureC?: number;
  weightKg?: number;
  heightCm?: number;
  oxygenSaturation?: number;
}

export type RecordStatus = "draft" | "finalized";

export interface MedicalRecord {
  id: string;
  patientId: Ref<PatientSummary>;
  doctorId: Ref<DoctorRef>;
  status: RecordStatus;
  encounterDate: string;
  chiefComplaint?: string;
  diagnosis: string;
  notes?: string;
  vitals?: Vitals;
  recordHash?: string;
  prevHash?: string;
  finalizedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Addendum {
  id: string;
  recordId: string;
  patientId: string;
  doctorId: Ref<DoctorRef>;
  reason: string;
  content: string;
  recordHash: string;
  createdAt: string;
}

export interface AuditActor {
  id: string;
  name: string;
  email: string;
  role: UserRole;
}

export interface AuditEntry {
  id: string;
  actorId?: Ref<AuditActor>;
  actorRole?: string;
  action: string;
  resourceType: string;
  resourceId?: string;
  patientId?: string;
  ip?: string;
  metadata?: Record<string, unknown>;
  createdAt: string;
}

export type ReportCategory =
  | "X-ray"
  | "MRI"
  | "CT Scan"
  | "Ultrasound"
  | "ECG"
  | "Blood Test"
  | "Other";

export interface Report {
  id: string;
  patientId: string;
  doctorId: Ref<DoctorRef>;
  recordId?: string;
  category: ReportCategory;
  description: string;
  fileId: string;
  uploadedAt: string;
  createdAt: string;
}

export interface Medicine {
  name: string;
  dosage: string;
  frequency: string;
  duration: string;
  instructions?: string;
}

export interface Prescription {
  id: string;
  patientId: string;
  doctorId: Ref<DoctorRef>;
  recordId?: string;
  type: "manual" | "upload";
  medicines: Medicine[];
  notes?: string;
  fileId?: string;
  issuedAt: string;
  createdAt: string;
}

export interface Appointment {
  id: string;
  doctorId: string;
  patientId: Ref<PatientSummary>;
  date: string;
  startTime: string;
  endTime: string;
  status: "booked" | "cancelled" | "completed";
  reason?: string;
  createdAt: string;
}

export interface AvailabilityRule {
  id: string;
  doctorId: string;
  weekday: number;
  startTime: string;
  endTime: string;
  slotMinutes: number;
  isActive: boolean;
}

export interface AvailabilityException {
  id: string;
  doctorId: string;
  date: string;
  allDay: boolean;
  startTime?: string;
  endTime?: string;
  reason?: string;
}

export interface TimeSlot {
  startTime: string;
  endTime: string;
}

export interface OverviewStats {
  patients: number;
  finalizedRecords: number;
  upcomingAppointments: number;
  reports: number;
}

export interface DoctorOverview {
  stats: OverviewStats;
  recentRecords: MedicalRecord[];
}

export interface PatientListResponse {
  patients: Patient[];
}

export interface PatientResponse {
  patient: Patient;
  accessExpiresAt: string | null;
  canManageQrCard: boolean;
}

export interface PatientCardResponse {
  patient: Patient;
  qrImage: string;
  issuedAt: string;
  rotated?: boolean;
}

export interface QrImageResponse {
  qrImage: string;
  issuedAt: string;
}

export interface CreatePatientResponse {
  patient: Patient;
  qrImage: string;
  accessExpiresAt: string | null;
}

export interface QrVerifyResponse {
  patient: Patient;
  accessExpiresAt: string;
}

export interface ChainVerification {
  recordId: string;
  valid: boolean;
  recordChecks: Array<{
    recordId: string;
    chainSequence: number | null;
    hashValid: boolean;
    linkValid: boolean;
  }>;
  addendumChecks: Array<{
    addendumId: string;
    chainSequence: number | null;
    hashValid: boolean;
    linkValid: boolean;
  }>;
}

export interface PatientPortalProfile {
  patient: Patient;
  canManageQrCard: boolean;
}
