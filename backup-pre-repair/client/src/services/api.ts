import type {
  Addendum,
  Appointment,
  AuditEntry,
  AvailabilityException,
  AvailabilityRule,
  BloodGroup,
  ChainVerification,
  CreatePatientResponse,
  DoctorOverview,
  DoctorProfile,
  MedicalRecord,
  Patient,
  PatientCardResponse,
  PatientListResponse,
  PatientPortalProfile,
  PatientResponse,
  Prescription,
  QrImageResponse,
  QrVerifyResponse,
  Report,
  ReportCategory,
  Session,
  TimeSlot,
  User,
  UserRole
} from "../types/api";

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
  login: (input: { email: string; password: string; role: UserRole }) =>
    request<Session>("/auth/login", {
      method: "POST",
      body: JSON.stringify(input)
    }),
  registerPatient: (input: {
    fullName: string;
    email: string;
    mobile: string;
    password: string;
    confirmPassword: string;
  }) =>
    request<Session>("/auth/register/patient", {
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

export const patientPortalApi = {
  me: () => request<PatientPortalProfile>("/patient/me"),
  records: () =>
    request<{ records: MedicalRecord[] }>("/patient/records"),
  record: (id: string) =>
    request<{
      record: MedicalRecord;
      addenda: Addendum[];
      verification: ChainVerification;
    }>(`/patient/records/${id}`),
  reports: () => request<{ reports: Report[] }>("/patient/reports"),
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

export const adminApi = {
  records: (page = 1, limit = 50) =>
    request<{
      records: MedicalRecord[];
      pagination: { page: number; limit: number; total: number };
    }>(`/admin/records?page=${page}&limit=${limit}`),
  record: (id: string) =>
    request<{
      record: MedicalRecord;
      addenda: Addendum[];
      auditTrail: AuditEntry[];
    }>(`/admin/records/${id}`)
};

export type { User, DoctorProfile };
