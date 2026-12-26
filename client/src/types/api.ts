export type UserRole = "doctor" | "admin" | "patient";

export interface User {
  id: string;
  email: string;
  name: string;
  role: UserRole;
}

export interface DoctorProfile {
  id: string;
  doctorId: string | null;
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

export interface PasswordVerifiedResponse {
  stage: "passkey_required" | "password_change_required";
  enrollmentRequired: boolean;
  passwordChangeRequired: boolean;
  role: "doctor" | "admin";
  preAuthExpiresAt: string;
}

export interface PasskeyEnrollmentResponse extends PasswordVerifiedResponse {
  credential: WebAuthnCredential;
}

export type LoginResponse = Session | PasswordVerifiedResponse;

export interface RegisterPatientResponse {
  user: User;
  doctor: null;
  patient: Patient;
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
  photoUrl?: string | null;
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
  doctorId?: string | null;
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
  doctorId: Ref<DoctorRef>;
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

export interface PatientLookupResponse {
  patient: Patient;
  hasClinicalAccess: boolean;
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
  canViewQrCard?: boolean;
}

export interface DoctorDirectoryEntry {
  id: string;
  fullName: string;
  specialization: string;
  phone?: string | null;
  bio?: string | null;
}

export interface PatientAppointmentInput {
  doctorId: string;
  date: string;
  startTime: string;
  reason?: string;
}

export interface AdminStats {
  doctors: number;
  patients: number;
  finalizedRecords: number;
  draftRecords: number;
  reports: number;
  prescriptions: number;
  upcomingAppointments: number;
  activeQrTokens: number;
  auditEntries: number;
}

export interface Pagination {
  page: number;
  limit: number;
  total: number;
}

export interface AdminDoctorRow {
  id: string;
  userId: string | null;
  doctorId: string | null;
  doctorIdSequence: number | null;
  fullName: string;
  specialization: string;
  licenseNumber: string;
  phone: string | null;
  bio: string | null;
  email: string | null;
  accountStatus: string;
  createdAt: string;
  lastLoginAt: string | null;
}

export interface AdminPatientRow extends Patient {
  userId: string | null;
  hasAccount: boolean;
}

export interface QrTokenRow {
  id: string;
  patientId: string;
  patient: PatientSummary | string;
  tokenPrefix: string;
  tokenVersion: number;
  status: "active" | "revoked";
  issuedAt: string;
  rotatedAt: string | null;
  revokedAt: string | null;
  revokedBy?: { name?: string; email?: string } | null;
}

export interface AdminQrFilters {
  page?: number;
  limit?: number;
  status?: "all" | "active" | "revoked" | "replaced";
  search?: string;
  year?: string;
  date?: string;
  dateFrom?: string;
  dateTo?: string;
  sort?: "newest" | "oldest";
}

export interface AdminAppointmentFilters {
  page?: number;
  limit?: number;
  status?: "all" | "booked" | "cancelled" | "completed";
  search?: string;
  date?: string;
  month?: string;
  year?: string;
  dateFrom?: string;
  dateTo?: string;
  sort?: "newest" | "oldest";
}

export interface WebAuthnCredential {
  id: string;
  friendlyName: string | null;
  deviceType: "singleDevice" | "multiDevice";
  backedUp: boolean;
  transports: string[];
  createdAt: string;
  lastUsedAt: string | null;
}

export interface WebAuthnCredentialListResponse {
  credentials: WebAuthnCredential[];
}

export interface AdminSettings {
  application: string;
  sessionHours: number;
  accessGrantMinutes: number;
  maxUploadMb: number;
  qrPolicy: string;
  qrTokenExpiry: string;
  secretsExposed: boolean;
}

export interface AdminAuditEntry extends AuditEntry {
  userAgent?: string;
}
