import { z } from "zod";
import { BLOOD_GROUPS } from "../models/Patient";
import { REPORT_CATEGORIES } from "../models/Report";
import { isValidDateString, timeToMinutes } from "../services/slot.service";

const objectId = z
  .string()
  .regex(/^[a-f0-9]{24}$/i, "Invalid identifier.");

const optionalId = z.preprocess(
  (value) => (value === "" || value === null ? undefined : value),
  objectId.optional()
);

const optionalText = (max = 500) =>
  z.preprocess(
    (value) =>
      typeof value === "string" && value.trim() === ""
        ? undefined
        : value,
    z.string().trim().max(max).optional()
  );

const timeValue = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Time must use HH:mm format.");

const dateValue = z
  .string()
  .refine(isValidDateString, "Date must use YYYY-MM-DD format.");

const yearValue = z
  .string()
  .regex(/^\d{4}$/, "Year must use YYYY format.");

const monthValue = z
  .string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Month must use YYYY-MM format.");

const dateOfBirthValue = z
  .string()
  .refine(
    (value) => !Number.isNaN(Date.parse(value)),
    "Enter a valid date of birth."
  )
  .refine(
    (value) => new Date(value) <= new Date(),
    "Date of birth cannot be in the future."
  )
  .refine(
    (value) => new Date(value) >= new Date("1900-01-01T00:00:00.000Z"),
    "Enter a date of birth on or after 1 January 1900."
  );

const allergiesValue = z.preprocess(
  (value) => {
    if (typeof value === "string") {
      return value
        .split(",")
        .map((item) => item.trim())
        .filter(Boolean);
    }

    return value;
  },
  z.array(z.string().trim().max(100)).max(50).default([])
);

const passwordValue = z
  .string()
  .min(1, "Password is required.")
  .max(200)
  .refine(
    (value) => Buffer.byteLength(value, "utf8") <= 72,
    "Password must be 72 bytes or fewer."
  );

const newPasswordValue = z
  .string()
  .min(8, "Password must be at least 8 characters.")
  .max(200)
  .refine(
    (value) => Buffer.byteLength(value, "utf8") <= 72,
    "Password must be 72 bytes or fewer."
  )
  .refine(
    (value) => /[A-Za-z]/.test(value) && /\d/.test(value),
    "Password must include at least one letter and one number."
  );

export const loginSchema = z
  .object({
    // Doctors may sign in with MV-DOC-#### or their registered email; patients
    // and admins continue to use email.
    identifier: z.string().trim().max(120).optional(),
    email: z.string().trim().max(120).optional(),
    password: passwordValue,
    role: z.enum(["doctor", "admin", "patient"])
  })
  .transform((value) => ({
    identifier: (value.identifier || value.email || "").trim(),
    password: value.password,
    role: value.role
  }))
  .refine((value) => value.identifier.length > 0, {
    message: "Enter your Doctor ID or email.",
    path: ["identifier"]
  });

export const patientRegisterSchema = z
  .object({
    fullName: z.string().trim().min(2, "Enter your full name.").max(120),
    email: z.string().trim().toLowerCase().email("Enter a valid email."),
    mobile: z
      .string()
      .trim()
      .min(7, "Enter a valid mobile number.")
      .max(20, "Enter a valid mobile number.")
      .regex(
        /^\+?[\d\s-]{7,20}$/,
        "Enter a valid mobile number."
      ),
    password: newPasswordValue,
    confirmPassword: z.string().min(1, "Confirm your password.")
  })
  .refine((value) => value.password === value.confirmPassword, {
    message: "Passwords do not match.",
    path: ["confirmPassword"]
  });

export const patientCreateSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  dateOfBirth: dateOfBirthValue,
  sex: z.enum(["male", "female", "other"]),
  bloodGroup: z.enum(BLOOD_GROUPS),
  phone: optionalText(30),
  email: z.preprocess(
    (value) => (value === "" ? undefined : value),
    z.string().trim().toLowerCase().email("Enter a valid email.").optional()
  ),
  address: optionalText(300),
  emergencyContactName: optionalText(120),
  emergencyContactPhone: optionalText(30),
  allergies: allergiesValue
});

export const patientUpdateSchema = patientCreateSchema.partial();

// Patients may maintain their own clinical/contact details. Login email is
// deliberately excluded; changing it requires a separate account flow.
export const patientSelfUpdateSchema = patientCreateSchema
  .omit({ email: true })
  .partial();

export const passwordChangeSchema = z
  .object({
    currentPassword: passwordValue,
    newPassword: newPasswordValue,
    confirmPassword: z.string().min(1, "Confirm your new password.")
  })
  .refine((value) => value.newPassword === value.confirmPassword, {
    message: "Passwords do not match.",
    path: ["confirmPassword"]
  })
  .refine((value) => value.currentPassword !== value.newPassword, {
    message: "Choose a password different from your current one.",
    path: ["newPassword"]
  });

// First-login change uses a password-verified pre-auth transaction instead of
// a session, so the current password is proven by that transaction rather than
// resubmitted by the client.
export const preAuthPasswordChangeSchema = z
  .object({
    newPassword: newPasswordValue,
    confirmPassword: z.string().min(1, "Confirm your new password.")
  })
  .refine((value) => value.newPassword === value.confirmPassword, {
    message: "Passwords do not match.",
    path: ["confirmPassword"]
  });

export const doctorProfileUpdateSchema = z.object({
  fullName: z.string().trim().min(2).max(120).optional(),
  specialization: z.string().trim().min(2).max(120).optional(),
  phone: optionalText(30),
  bio: optionalText(1000)
});

const vitalsSchema = z.object({
  bloodPressure: optionalText(20),
  heartRate: z.coerce.number().min(0).max(400).optional(),
  temperatureC: z.coerce.number().min(0).max(60).optional(),
  weightKg: z.coerce.number().min(0).max(500).optional(),
  heightCm: z.coerce.number().min(0).max(300).optional(),
  oxygenSaturation: z.coerce.number().min(0).max(100).optional()
});

export const recordCreateSchema = z.object({
  encounterDate: z
    .string()
    .refine(
      (value) => !Number.isNaN(Date.parse(value)),
      "Enter a valid encounter date."
    ),
  chiefComplaint: optionalText(500),
  diagnosis: z.string().trim().min(2).max(2000),
  notes: optionalText(5000),
  vitals: vitalsSchema.optional()
});

export const recordUpdateSchema = recordCreateSchema.partial();

export const addendumSchema = z.object({
  reason: z.string().trim().min(3).max(500),
  content: z.string().trim().min(3).max(5000)
});

const medicineSchema = z.object({
  name: z.string().trim().min(1).max(120),
  dosage: z.string().trim().min(1).max(120),
  frequency: z.string().trim().min(1).max(120),
  duration: z.string().trim().min(1).max(120),
  instructions: optionalText(300)
});

export const prescriptionCreateSchema = z.object({
  recordId: optionalId,
  medicines: z.array(medicineSchema).min(1).max(30),
  notes: optionalText(1000)
});

export const prescriptionUploadSchema = z.object({
  recordId: optionalId,
  notes: optionalText(1000)
});

export const reportUploadSchema = z.object({
  category: z.enum(REPORT_CATEGORIES),
  description: z.string().trim().min(3).max(1000),
  recordId: optionalId
});

const availabilityRuleSchema = z
  .object({
    weekday: z.coerce.number().int().min(0).max(6),
    startTime: timeValue,
    endTime: timeValue,
    slotMinutes: z.coerce.number().int().min(5).max(120),
    isActive: z.boolean().default(true)
  })
  .refine(
    (rule) => timeToMinutes(rule.endTime) > timeToMinutes(rule.startTime),
    { message: "End time must be after start time.", path: ["endTime"] }
  );

export const availabilityRulesSchema = z.object({
  rules: z.array(availabilityRuleSchema).max(50)
});

export const availabilityExceptionSchema = z
  .object({
    date: dateValue,
    allDay: z.boolean().default(true),
    startTime: timeValue.optional(),
    endTime: timeValue.optional(),
    reason: optionalText(300)
  })
  .refine(
    (value) =>
      value.allDay ||
      (Boolean(value.startTime) &&
        Boolean(value.endTime) &&
        timeToMinutes(value.endTime as string) >
          timeToMinutes(value.startTime as string)),
    {
      message: "A partial-day exception needs a valid start and end time.",
      path: ["startTime"]
    }
  );

export const appointmentCreateSchema = z.object({
  patientId: objectId,
  date: dateValue,
  startTime: timeValue,
  reason: optionalText(300)
});

export const patientAppointmentCreateSchema = z.object({
  doctorId: objectId,
  date: dateValue,
  startTime: timeValue,
  reason: optionalText(300)
});

export const qrVerifySchema = z.object({
  token: z.string().trim().min(20).max(200)
});

export const patientSearchSchema = z.object({
  search: z.string().trim().max(120).optional()
});

export const adminRecordQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(100_000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(50)
});

export const dateQuerySchema = z.object({
  date: dateValue
});

const paginationFields = {
  page: z.coerce.number().int().min(1).max(100_000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(50)
};

export const adminDirectoryQuerySchema = z.object({
  ...paginationFields,
  search: z.string().trim().max(120).optional(),
  sortBy: z.enum(["name", "doctorId"]).default("name"),
  sortDir: z.enum(["asc", "desc"]).default("asc")
});

export const adminAuditQuerySchema = z.object({
  ...paginationFields,
  action: z.string().trim().max(120).optional(),
  resourceType: z.string().trim().max(80).optional()
});

export const adminQrQuerySchema = z.object({
  ...paginationFields,
  status: z.enum(["all", "active", "revoked", "replaced"]).default("all"),
  search: z.string().trim().max(120).optional(),
  year: yearValue.optional(),
  date: dateValue.optional(),
  dateFrom: dateValue.optional(),
  dateTo: dateValue.optional(),
  sort: z.enum(["newest", "oldest"]).default("newest")
});

export const adminAppointmentQuerySchema = z.object({
  ...paginationFields,
  status: z.enum(["all", "booked", "cancelled", "completed"]).default("all"),
  search: z.string().trim().max(120).optional(),
  date: dateValue.optional(),
  month: monthValue.optional(),
  year: yearValue.optional(),
  dateFrom: dateValue.optional(),
  dateTo: dateValue.optional(),
  sort: z.enum(["newest", "oldest"]).default("newest")
});

export const patientLookupSchema = z.object({
  code: z.string().trim().min(1).max(40)
});

export const webauthnVerifySchema = z.object({
  challengeId: objectId,
  response: z.unknown()
});

export const webauthnRegisterVerifySchema = z.object({
  response: z.unknown(),
  friendlyName: optionalText(60)
});

export const adminReportQuerySchema = z.object({
  ...paginationFields,
  category: z.enum(REPORT_CATEGORIES).optional()
});

export const fileQuerySchema = z.object({
  download: z.enum(["0", "1"]).optional()
});

export const reportFileQuerySchema = z.object({
  download: z.enum(["0", "1"]).optional()
});
