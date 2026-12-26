import type {
  Addendum,
  AdminAppointmentFilters,
  AdminAuditEntry,
  AdminDoctorRow,
  AdminPatientRow,
  AdminQrFilters,
  AdminSettings,
  AdminStats,
  Appointment,
  AuditEntry,
  AvailabilityException,
  AvailabilityRule,
  BloodGroup,
  ChainVerification,
  CreatePatientResponse,
  DoctorDirectoryEntry,
  DoctorOverview,
  DoctorProfile,
  MedicalRecord,
  Pagination,
  PasskeyEnrollmentResponse,
  Patient,
  PatientAppointmentInput,
  PatientCardResponse,
  PatientListResponse,
  PatientPortalProfile,
  PatientResponse,
  PatientLookupResponse,
  PasswordVerifiedResponse,
  Prescription,
  QrImageResponse,
  QrTokenRow,
  QrVerifyResponse,
  RegisterPatientResponse,
  Report,
  ReportCategory,
  Session,
  TimeSlot,
  User,
  UserRole,
  WebAuthnCredential,
  WebAuthnCredentialListResponse
} from "../types/api";
import type {
  AuthenticationResponseJSON,
  PublicKeyCredentialCreationOptionsJSON,
  PublicKeyCredentialRequestOptionsJSON,
  RegistrationResponseJSON
} from "@simplewebauthn/browser";

export class ApiError extends Error {
  readonly status: number;
  readonly details?: unknown;

  constructor(status: number, message: string, details?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.details = details;
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  const isForm = init.body instanceof FormData;

  if (init.body && !isForm) {
    headers.set("Content-Type", "application/json");
  }

  const response = await fetch(`/api${path}`, {
    credentials: "include",
    ...init,
    headers
  });

  if (response.status === 204) {
    return undefined as T;
  }

  const contentType = response.headers.get("content-type") ?? "";
  const payload = contentType.includes("application/json")
    ? await response.json()
    : null;

  if (!response.ok) {
    const message =
      payload?.error?.message ?? `Request failed (${response.status}).`;
    throw new ApiError(response.status, message, payload?.error?.details);
  }

  return payload as T;
}

export function downloadUrl(path: string): string {
  return `/api${path}`;
}

export function reportFileUrl(reportId: string, download = false): string {
  const query = download ? "?download=1" : "";
  return `/api/reports/${reportId}/file${query}`;
}

export function patientReportFileUrl(reportId: string, download = false): string {
  const query = download ? "?download=1" : "";
  return `/api/patient/reports/${reportId}/file${query}`;
}

export const authApi = {
  me: async (): Promise<Session | null> => {
    try {
      return await request<Session>("/auth/me");
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        return null;
      }

      throw error;
    }
  },
  login: (input: { email?: string; identifier?: string; password: string; role: UserRole }) =>
    request<Session | PasswordVerifiedResponse>("/auth/login", {
      method: "POST",
      body: JSON.stringify({
        identifier: input.identifier ?? input.email ?? "",
        password: input.password,
        role: input.role
      })
    }),
  cancelPendingLogin: () =>
    request<{ success: boolean }>("/auth/preauth/cancel", { method: "POST" }),
  completePasswordChange: (input: { newPassword: string; confirmPassword: string }) =>
    request<PasswordVerifiedResponse>("/auth/preauth/change-password", {
      method: "POST",
      body: JSON.stringify(input)
    }),
  registerDoctor: (form: FormData) =>
    request<any>("/auth/register/doctor", { method: "POST", body: form }),
  verifyDoctorApplicationEmail: (token: string) =>
    request<any>("/auth/doctor-applications/verify-email", {
      method: "POST",
      body: JSON.stringify({ token })
    }),
  doctorApplicationStatus: (ref: string, token: string) =>
    request<any>(
      `/auth/doctor-applications/status?ref=${encodeURIComponent(ref)}&token=${encodeURIComponent(token)}`
    ),
  resubmitDoctorApplication: (id: string, form: FormData) =>
    request<any>(`/auth/doctor-applications/${id}/resubmit`, {
      method: "POST",
      body: form
    }),
  registerPatient: (input: {
    fullName: string;
    email: string;
    mobile: string;
    password: string;
    confirmPassword: string;
  }) =>
    request<RegisterPatientResponse>("/auth/register/patient", {
      method: "POST",
      body: JSON.stringify(input)
    }),
  logout: () => request<{ success: boolean }>("/auth/logout", { method: "POST" })
};

export interface PatientInput {
  fullName: string;
  dateOfBirth: string;
  sex: "male" | "female" | "other";
  bloodGroup: BloodGroup;
  phone?: string;
  email?: string;
  address?: string;
  emergencyContactName?: string;
  emergencyContactPhone?: string;
  allergies?: string[];
  photo?: File | null;
}

function patientForm(input: PatientInput): FormData {
  const form = new FormData();
  form.set("fullName", input.fullName);
  form.set("dateOfBirth", input.dateOfBirth);
  form.set("sex", input.sex);
  form.set("bloodGroup", input.bloodGroup);

  const textKeys = [
    "phone",
    "email",
    "address",
    "emergencyContactName",
    "emergencyContactPhone"
  ] as const;

  for (const key of textKeys) {
    const value = input[key];

    if (value) {
      form.set(key, value);
    }
  }

  if (input.allergies && input.allergies.length > 0) {
    form.set("allergies", input.allergies.join(","));
  }

  if (input.photo) {
    form.set("photo", input.photo);
  }

  return form;
}

export const patientApi = {
  list: (search?: string) =>
    request<PatientListResponse>(
      `/patients${search ? `?search=${encodeURIComponent(search)}` : ""}`
    ),
  get: (id: string) => request<PatientResponse>(`/patients/${id}`),
  lookup: (code: string) =>
    request<PatientLookupResponse>(
      `/patients/lookup?code=${encodeURIComponent(code.trim())}`
    ),
  create: (input: PatientInput) =>
    request<CreatePatientResponse>("/patients", {
      method: "POST",
      body: patientForm(input)
    }),
  update: (id: string, input: PatientInput) =>
    request<{ patient: Patient }>(`/patients/${id}`, {
      method: "PATCH",
      body: patientForm(input)
    }),
  card: (id: string) => request<PatientCardResponse>(`/patients/${id}/card`),
  rotateQr: (id: string) =>
    request<QrImageResponse>(`/patients/${id}/qr/rotate`, { method: "POST" }),
  access: (id: string) =>
    request<{ accessExpiresAt: string | null }>(`/patients/${id}/access`),
  records: (id: string) =>
    request<{ records: MedicalRecord[] }>(`/patients/${id}/records`),
  createRecord: (
    id: string,
    input: {
      encounterDate: string;
      chiefComplaint?: string;
      diagnosis: string;
      notes?: string;
      vitals?: MedicalRecord["vitals"];
    }
  ) =>
    request<{ record: MedicalRecord }>(`/patients/${id}/records`, {
      method: "POST",
      body: JSON.stringify(input)
    }),
  reports: (id: string) =>
    request<{ reports: Report[] }>(`/patients/${id}/reports`),
  uploadReport: (
    id: string,
    input: {
      category: ReportCategory;
      description: string;
      recordId?: string;
      file: File;
    }
  ) => {
    const form = new FormData();
    form.set("category", input.category);
    form.set("description", input.description);

    if (input.recordId) {
      form.set("recordId", input.recordId);
    }

    form.set("file", input.file);

    return request<{ report: Report }>(`/patients/${id}/reports`, {
      method: "POST",
      body: form
    });
  },
  prescriptions: (id: string) =>
    request<{ prescriptions: Prescription[] }>(`/patients/${id}/prescriptions`),
  createPrescription: (
    id: string,
    input: {
      recordId?: string;
      medicines: Prescription["medicines"];
      notes?: string;
    }
  ) =>
    request<{ prescription: Prescription }>(`/patients/${id}/prescriptions`, {
      method: "POST",
      body: JSON.stringify(input)
    }),
  uploadPrescription: (
    id: string,
    input: { recordId?: string; notes?: string; file: File }
  ) => {
    const form = new FormData();

    if (input.recordId) {
      form.set("recordId", input.recordId);
    }

    if (input.notes) {
      form.set("notes", input.notes);
    }

    form.set("file", input.file);

    return request<{ prescription: Prescription }>(
      `/patients/${id}/prescriptions/upload`,
      { method: "POST", body: form }
    );
  }
};

export interface PatientSelfProfileInput {
  fullName?: string;
  dateOfBirth?: string;
  sex?: Patient["sex"];
  bloodGroup?: BloodGroup;
  phone?: string;
  address?: string;
  emergencyContactName?: string;
  emergencyContactPhone?: string;
  allergies?: string[];
  photo?: File | null;
}

function patientSelfForm(input: PatientSelfProfileInput): FormData {
  const form = new FormData();

  for (const key of [
    "fullName",
    "dateOfBirth",
    "sex",
    "bloodGroup",
    "phone",
    "address",
    "emergencyContactName",
    "emergencyContactPhone"
  ] as const) {
    const value = input[key];

    if (value) {
      form.set(key, value);
    }
  }

  if (input.allergies && input.allergies.length > 0) {
    form.set("allergies", input.allergies.join(","));
  }

  if (input.photo) {
    form.set("photo", input.photo);
  }

  return form;
}

export const patientPortalApi = {
  me: () => request<PatientPortalProfile>("/patient/me"),
  updateProfile: (input: PatientSelfProfileInput) =>
    request<{ patient: Patient }>("/patient/me", {
      method: "PATCH",
      body: patientSelfForm(input)
    }),
  changePassword: (input: {
    currentPassword: string;
    newPassword: string;
    confirmPassword: string;
  }) =>
    request<{ success: boolean }>("/patient/me/password", {
      method: "POST",
      body: JSON.stringify(input)
    }),
  card: () => request<PatientCardResponse>("/patient/me/card"),
  doctors: () =>
    request<{ doctors: DoctorDirectoryEntry[] }>("/patient/doctors"),
  slots: (doctorId: string, date: string) =>
    request<{ date: string; slots: TimeSlot[] }>(
      `/patient/doctors/${doctorId}/slots?date=${encodeURIComponent(date)}`
    ),
  appointments: () =>
    request<{ appointments: Appointment[] }>("/patient/appointments"),
  bookAppointment: (input: PatientAppointmentInput) =>
    request<{ appointment: Appointment }>("/patient/appointments", {
      method: "POST",
      body: JSON.stringify(input)
    }),
  cancelAppointment: (id: string) =>
    request<{ appointment: Appointment }>(
      `/patient/appointments/${id}/cancel`,
      { method: "POST" }
    ),
  records: () =>
    request<{ records: MedicalRecord[] }>("/patient/records"),
  record: (id: string) =>
    request<{
      record: MedicalRecord;
      addenda: Addendum[];
      verification: ChainVerification;
    }>(`/patient/records/${id}`),
  reports: () => request<{ reports: Report[] }>("/patient/reports"),
  reportFile: (reportId: string, download: boolean) =>
    fetch(patientReportFileUrl(reportId, download), {
      credentials: "include"
    }),
  prescriptions: () =>
    request<{ prescriptions: Prescription[] }>("/patient/prescriptions")
};

export const recordApi = {
  get: (id: string) =>
    request<{ record: MedicalRecord; addenda: Addendum[] }>(`/records/${id}`),
  update: (
    id: string,
    input: {
      encounterDate?: string;
      chiefComplaint?: string;
      diagnosis?: string;
      notes?: string;
      vitals?: MedicalRecord["vitals"];
    }
  ) =>
    request<{ record: MedicalRecord }>(`/records/${id}`, {
      method: "PATCH",
      body: JSON.stringify(input)
    }),
  finalize: (id: string) =>
    request<{ record: MedicalRecord }>(`/records/${id}/finalize`, {
      method: "POST"
    }),
  addAddendum: (id: string, input: { reason: string; content: string }) =>
    request<{ addendum: Addendum }>(`/records/${id}/addenda`, {
      method: "POST",
      body: JSON.stringify(input)
    }),
  audit: (id: string) =>
    request<{ entries: AuditEntry[] }>(`/records/${id}/audit`)
};

export const qrApi = {
  verify: (token: string) =>
    request<QrVerifyResponse>("/qr/verify", {
      method: "POST",
      body: JSON.stringify({ token })
    })
};

export const doctorApi = {
  overview: () => request<DoctorOverview>("/doctor/overview"),
  history: () => request<{ records: MedicalRecord[] }>("/doctor/history"),
  profile: () => request<{ doctor: DoctorProfile }>("/doctor/profile"),
  updateProfile: (input: {
    fullName?: string;
    specialization?: string;
    phone?: string;
    bio?: string;
  }) =>
    request<{ doctor: DoctorProfile }>("/doctor/profile", {
      method: "PATCH",
      body: JSON.stringify(input)
    }),
  changePassword: (input: {
    currentPassword: string;
    newPassword: string;
    confirmPassword: string;
  }) =>
    request<{ success: boolean }>("/doctor/password", {
      method: "POST",
      body: JSON.stringify(input)
    }),
  availability: () =>
    request<{
      rules: AvailabilityRule[];
      exceptions: AvailabilityException[];
    }>("/doctor/availability"),
  saveRules: (
    rules: Array<{
      weekday: number;
      startTime: string;
      endTime: string;
      slotMinutes: number;
      isActive: boolean;
    }>
  ) =>
    request<{ rules: AvailabilityRule[] }>("/doctor/availability/rules", {
      method: "PUT",
      body: JSON.stringify({ rules })
    }),
  addException: (input: {
    date: string;
    allDay: boolean;
    startTime?: string;
    endTime?: string;
    reason?: string;
  }) =>
    request<{ exception: AvailabilityException }>(
      "/doctor/availability/exceptions",
      { method: "POST", body: JSON.stringify(input) }
    ),
  deleteException: (id: string) =>
    request<{ success: boolean }>(`/doctor/availability/exceptions/${id}`, {
      method: "DELETE"
    }),
  slots: (date: string) =>
    request<{ date: string; slots: TimeSlot[] }>(
      `/doctor/slots?date=${encodeURIComponent(date)}`
    ),
  appointments: () =>
    request<{ appointments: Appointment[] }>("/doctor/appointments"),
  bookAppointment: (input: {
    patientId: string;
    date: string;
    startTime: string;
    reason?: string;
  }) =>
    request<{ appointment: Appointment }>("/doctor/appointments", {
      method: "POST",
      body: JSON.stringify(input)
    })
};

export const doctorApplicationApi = {
  list: (params?: { search?: string; status?: string; page?: number; pageSize?: number }) => {
    const q = new URLSearchParams();
    if (params?.search) q.set("search", params.search);
    if (params?.status) q.set("status", params.status);
    if (params?.page) q.set("page", String(params.page));
    if (params?.pageSize) q.set("pageSize", String(params.pageSize));
    const suffix = q.toString() ? `?${q.toString()}` : "";
    return request<any>(`/admin/doctor-applications${suffix}`);
  },
  get: (id: string) => request<any>(`/admin/doctor-applications/${id}`),
  review: (id: string, input: any) => request<any>(`/admin/doctor-applications/${id}/review`, { method: "PATCH", body: JSON.stringify(input) }),
  approve: (id: string, notes?: string) => request<any>(`/admin/doctor-applications/${id}/approve`, { method: "POST", body: JSON.stringify({ notes }) }),
  resendCredentials: (id: string) => request<any>(`/admin/doctor-applications/${id}/resend-credentials`, { method: "POST" }),
  documentUrl: (appId: string, fileId: string, download = false) => `/api/admin/doctor-applications/${appId}/documents/${fileId}${download ? "?download=1" : ""}`
};

export const adminApi = {
  overview: () => request<{ stats: AdminStats }>("/admin/overview"),
  doctors: (
    page = 1,
    limit = 50,
    search?: string,
    sortBy?: "name" | "doctorId",
    sortDir?: "asc" | "desc"
  ) =>
    request<{ doctors: AdminDoctorRow[]; pagination: Pagination }>(
      `/admin/doctors?page=${page}&limit=${limit}${
        search ? `&search=${encodeURIComponent(search)}` : ""
      }${sortBy ? `&sortBy=${sortBy}` : ""}${sortDir ? `&sortDir=${sortDir}` : ""}`
    ),
  patients: (page = 1, limit = 50, search?: string) =>
    request<{ patients: AdminPatientRow[]; pagination: Pagination }>(
      `/admin/patients?page=${page}&limit=${limit}${
        search ? `&search=${encodeURIComponent(search)}` : ""
      }`
    ),
  records: (page = 1, limit = 50) =>
    request<{
      records: MedicalRecord[];
      pagination: Pagination;
    }>(`/admin/records?page=${page}&limit=${limit}`),
  record: (id: string) =>
    request<{
      record: MedicalRecord;
      addenda: Addendum[];
      auditTrail: AuditEntry[];
    }>(`/admin/records/${id}`),
  reports: (page = 1, limit = 50, category?: string) =>
    request<{ reports: Report[]; pagination: Pagination }>(
      `/admin/reports?page=${page}&limit=${limit}${
        category ? `&category=${encodeURIComponent(category)}` : ""
      }`
    ),
  qrTokens: (filters: AdminQrFilters = {}) => {
    const { page = 1, limit = 50, status = "all", ...rest } = filters;
    const params = new URLSearchParams({
      page: String(page),
      limit: String(limit),
      status
    });

    for (const [key, value] of Object.entries(rest)) {
      if (value) {
        params.set(key, String(value));
      }
    }

    return request<{ tokens: QrTokenRow[]; pagination: Pagination }>(
      `/admin/qr?${params.toString()}`
    );
  },
  retrieveQr: (patientId: string) =>
    request<PatientCardResponse>(`/admin/qr/${patientId}/card`),
  rotateQr: (patientId: string) =>
    request<QrImageResponse>(`/admin/qr/${patientId}/rotate`, {
      method: "POST"
    }),
  revokeQr: (patientId: string) =>
    request<{ revoked: number }>(`/admin/qr/${patientId}/revoke`, {
      method: "POST"
    }),
  appointments: (filters: AdminAppointmentFilters = {}) => {
    const { page = 1, limit = 50, status = "all", ...rest } = filters;
    const params = new URLSearchParams({
      page: String(page),
      limit: String(limit),
      status
    });

    for (const [key, value] of Object.entries(rest)) {
      if (value) {
        params.set(key, String(value));
      }
    }

    return request<{ appointments: Appointment[]; pagination: Pagination }>(
      `/admin/appointments?${params.toString()}`
    );
  },
  auditLogs: (page = 1, limit = 50, action?: string, resourceType?: string) =>
    request<{ entries: AdminAuditEntry[]; pagination: Pagination }>(
      `/admin/audit-logs?page=${page}&limit=${limit}${
        action ? `&action=${encodeURIComponent(action)}` : ""
      }${resourceType ? `&resourceType=${encodeURIComponent(resourceType)}` : ""}`
    ),
  settings: () => request<{ settings: AdminSettings }>("/admin/settings")
};

export const webauthnApi = {
  registerOptions: () =>
    request<{
      options: PublicKeyCredentialCreationOptionsJSON;
      challengeId: string;
    }>("/webauthn/register/options", { method: "POST" }),
  registerVerify: (input: {
    response: RegistrationResponseJSON;
    friendlyName?: string;
  }) =>
    request<{ credential: WebAuthnCredential }>("/webauthn/register/verify", {
      method: "POST",
      body: JSON.stringify(input)
    }),
  credentials: () =>
    request<WebAuthnCredentialListResponse>("/webauthn/credentials"),
  revoke: (id: string) =>
    request<{ success: boolean }>(`/webauthn/credentials/${id}`, {
      method: "DELETE"
    }),
  passkeyOptions: () =>
    request<{
      options: PublicKeyCredentialRequestOptionsJSON;
      challengeId: string;
    }>("/webauthn/passkey/options", { method: "POST" }),
  passkeyVerify: (input: {
    challengeId: string;
    response: AuthenticationResponseJSON;
  }) =>
    request<Session>("/webauthn/passkey/verify", {
      method: "POST",
      body: JSON.stringify(input)
    }),
  enrollmentOptions: () =>
    request<{
      options: PublicKeyCredentialCreationOptionsJSON;
      challengeId: string;
    }>("/webauthn/enroll/options", { method: "POST" }),
  enrollmentVerify: (input: {
    response: RegistrationResponseJSON;
    friendlyName?: string;
  }) =>
    request<PasskeyEnrollmentResponse>("/webauthn/enroll/verify", {
      method: "POST",
      body: JSON.stringify(input)
    })
};

export type { User, DoctorProfile };
