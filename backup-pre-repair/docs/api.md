# API Reference

Base path: `/api`. JSON is used for all request bodies except multipart uploads.
Successful responses return domain objects; identifiers are serialized as `id`.

## Authentication

- Login sets an httpOnly, `SameSite=Strict` cookie named `medvault_session`
  (`__Host-medvault_session` in production).
- Protected routes require that cookie. There is no bearer-token flow.
- Roles: `doctor` and `admin`. Each route group enforces its allowed role(s).
- Login, QR verification, and uploads have dedicated rate limits.

### Error shape

```json
{
  "error": {
    "status": 400,
    "message": "Please check the highlighted fields.",
    "details": {}
  }
}
```

`details` is present for validation failures and is omitted otherwise. In
production, non-operational errors return a generic message.

## Health

### `GET /health`

Public.

```json
{
  "status": "ok",
  "service": "medvault-api"
}
```

The public response intentionally omits environment, database, uptime, and
timestamp details.

## Auth

### `POST /auth/login`

Public. Rate limited.

```json
{ "email": "doctor@medvault.local", "password": "…", "role": "doctor" }
```

Response: `{ "user": { "id", "email", "name", "role" }, "doctor": { … } | null }`.
Sets the session cookie.

### `POST /auth/logout`

Authenticated. Increments the account's `tokenVersion`, invalidating all
existing sessions for that user, then clears the cookie.

### `GET /auth/me`

Authenticated. Returns the current `{ user, doctor }` pair.

## Patients

Patient registry and clinical routes require the `doctor` role. QR card routes
accept `doctor` and `admin`; the controller then restricts card management to
the patient's creator or an administrator.

A doctor may access a patient after creating them, holding an unexpired QR
access grant, or authoring a medical record for them. An appointment alone does
not grant access.

### `GET /patients?search=…`

Returns accessible patients, most recent first, capped at 100. Search matches
name or patient code.

```json
{ "patients": [ { "id", "patientCode", "fullName", … } ] }
```

### `POST /patients`

Multipart (`photo` optional) or JSON. Fields:

| Field | Required | Notes |
| ----- | -------- | ----- |
| `fullName` | Yes | 2-120 chars |
| `dateOfBirth` | Yes | Parsable date, not future, on/after 1900-01-01 |
| `sex` | Yes | `male`, `female`, `other` |
| `bloodGroup` | Yes | `A+` … `O-` |
| `phone`, `email`, `address` | No | Contact details |
| `emergencyContactName`, `emergencyContactPhone` | No | |
| `allergies` | No | Array or comma-separated string |

Response `201`:

```json
{
  "patient": { … },
  "qrImage": "data:image/png;base64,…",
  "accessExpiresAt": "2026-12-02T10:30:00.000Z"
}
```

Creating a patient also issues a QR token and an access grant for the creator.

### `GET /patients/:id`

Returns `{ patient, accessExpiresAt, canManageQrCard }`. Writes a
`patient.view` audit entry. `canManageQrCard` is `true` only for the doctor who
created the patient.

### `PATCH /patients/:id`

Multipart (`photo` optional) or JSON. Accepts any subset of patient fields.

### `GET /patients/:id/card`

Doctor (patient creator only) or admin. Returns `{ patient, qrImage, issuedAt }`,
issuing an active token if needed. Rate limited to 30 requests per minute.

### `POST /patients/:id/qr/rotate`

Doctor (patient creator only) or admin. Revokes the active token and returns
`{ qrImage, issuedAt }`. Rate limited to 30 requests per minute.

### `GET /patients/:id/access`

Returns `{ accessExpiresAt }` for the current doctor, or `null`.

## QR

### `POST /qr/verify`

Doctor only. Rate limited.

```json
{ "token": "mvh1_…" }
```

Response `200`: `{ patient, accessExpiresAt }`. Invalid, revoked, or unknown
tokens return `400`; failures are audited.

## Medical records

### `GET /patients/:id/records`

Returns `{ records }` with populated `doctorId` (`fullName`, `specialization`).

### `POST /patients/:id/records`

```json
{
  "encounterDate": "2026-12-02T09:00:00.000Z",
  "chiefComplaint": "…",
  "diagnosis": "…",
  "notes": "…",
  "vitals": {
    "bloodPressure": "120/80",
    "heartRate": 72,
    "temperatureC": 36.8,
    "weightKg": 70,
    "heightCm": 175,
    "oxygenSaturation": 98
  }
}
```

`diagnosis` and `encounterDate` are required. Response `201`: `{ record }`.

### `GET /records/:id`

Doctor or admin. Returns `{ record, addenda }`.

- Doctors must have patient access; views are audited.
- Admins may only read `finalized` records (`403` otherwise).

### `PATCH /records/:id`

Doctor and author only. Drafts only. Accepts a subset of record fields.

### `POST /records/:id/finalize`

Doctor and author only. Computes `recordHash` and `prevHash`, sets
`status: "finalized"`, `finalizedAt`, and `finalizedBy`. Returns `{ record }`.
`409` if already finalized.

### `POST /records/:id/addenda`

Doctor with patient access. Finalized records only.

```json
{ "reason": "Correction reason", "content": "Addendum text" }
```

Response `201`: `{ addendum }` with its own `recordHash`.

### `GET /records/:id/audit`

Doctor or admin (finalized only for admin). Returns `{ entries }` sorted
chronologically. The read itself is audited.

### `GET /records/:id/verify`

Doctor or admin. Requires a finalized record. Recomputes the patient's record
chain up to this record and checks each addendum hash and chain link.

```json
{
  "recordId": "…",
  "valid": true,
  "recordChecks": [
    { "recordId": "…", "chainSequence": 1, "hashValid": true, "linkValid": true }
  ],
  "addendumChecks": []
}
```

## Reports

### `GET /patients/:id/reports`

Returns `{ reports }` with populated `doctorId`, newest first.

### `POST /patients/:id/reports`

Multipart (`file` required). Fields: `category`, `description`, optional
`recordId`. Allowed files: PDF, JPEG, PNG.

### `GET /reports/:id/file`

Doctor only, access checked. Streams the stored file inline and audits the view.

## Prescriptions

### `GET /patients/:id/prescriptions`

Returns `{ prescriptions }` with populated `doctorId`, newest first.

### `POST /patients/:id/prescriptions`

```json
{
  "recordId": "optional record id",
  "medicines": [
    {
      "name": "…",
      "dosage": "…",
      "frequency": "…",
      "duration": "…",
      "instructions": "…"
    }
  ],
  "notes": "…"
}
```

At least one medicine is required.

### `POST /patients/:id/prescriptions/upload`

Multipart (`file` required), optional `recordId` and `notes`.

### `GET /prescriptions/:id/file`

Doctor only, access checked. Streams the uploaded prescription.

## Files

### `GET /files/:id`

Doctor only. Streams a file the doctor has patient access to. Used for patient
photos. Writes a `file.view` audit entry.

## Doctor workspace

All routes require the `doctor` role.

### `GET /doctor/overview`

```json
{
  "stats": {
    "patients": 12,
    "finalizedRecords": 30,
    "upcomingAppointments": 4,
    "reports": 8
  },
  "recentRecords": [ … ]
}
```

### `GET /doctor/history`

Returns the doctor's finalized records, newest first (max 300).

### `GET /doctor/availability`

Returns `{ rules, exceptions }`, with future exceptions only.

### `PUT /doctor/availability/rules`

Replaces all rules.

```json
{
  "rules": [
    {
      "weekday": 1,
      "startTime": "09:00",
      "endTime": "13:00",
      "slotMinutes": 30,
      "isActive": true
    }
  ]
}
```

`weekday` is 0 (Sunday) to 6 (Saturday). End must be after start.

### `POST /doctor/availability/exceptions`

```json
{
  "date": "2026-12-10",
  "allDay": true,
  "startTime": "12:00",
  "endTime": "14:00",
  "reason": "Conference"
}
```

Partial-day exceptions require valid start and end times. Past dates are
rejected.

### `DELETE /doctor/availability/exceptions/:id`

Deletes one of the doctor's own future/tracked exceptions.

### `GET /doctor/slots?date=YYYY-MM-DD`

Returns `{ date, slots }` where each slot is `{ startTime, endTime }` after
applying rules, exceptions, and booked appointments.

### `GET /doctor/appointments`

Returns `{ appointments }` with populated patient summary.

### `POST /doctor/appointments`

```json
{ "patientId": "…", "date": "2026-12-10", "startTime": "09:30", "reason": "…" }
```

The slot must be currently available; `409` if taken or invalid. Patient access
is required.

## Admin

All routes require the `admin` role and are read-only.

### `GET /admin/records?page=1&limit=50`

Returns finalized records only, newest first, with pagination:

```json
{
  "records": [ … ],
  "pagination": { "page": 1, "limit": 50, "total": 120 }
}
```

### `GET /admin/records/:id`

Returns `{ record, addenda, auditTrail }` for a finalized record. Non-finalized
or missing records return `404`.
