# API Reference

Base path: `/api`. JSON is used for all request bodies except multipart uploads.
Successful responses return domain objects; identifiers are serialized as `id`.

## Authentication

- Patient login sets an httpOnly, `SameSite=Strict` cookie named
  `medvault_session` (`__Host-medvault_session` in production).
- Doctor and admin login is two-stage: the password stage sets only a restricted
  httpOnly `medvault_preauth` cookie scoped to `/api` and returns
  `stage: "passkey_required"`. The session cookie is not set until the passkey
  ceremony succeeds.
- Protected routes require the session cookie. The pre-auth cookie is never
  accepted by `authenticate`. There is no bearer-token flow.
- Roles: `doctor`, `patient`, and `admin`. Each route group enforces its allowed
  role(s); the frontend never decides authorization.
- Login, the passkey stage, and patient registration are rate limited. QR
  verification, QR card operations, and uploads have their own limits.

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

`role` must be one of `doctor`, `patient`, or `admin` and must match the stored
account role.

Patient response: `{ "user": { "id", "email", "name", "role" }, "doctor": null,
"patient": { … } }`. Sets the session cookie.

Doctor/admin response: `{ "stage": "passkey_required", "enrollmentRequired":
true|false, "role": "doctor"|"admin", "preAuthExpiresAt": "…" }`. Sets only the
restricted pre-auth cookie; **no session cookie**. Continue with the WebAuthn
passkey endpoints.

### `POST /auth/preauth/cancel`

Public. Rate limited. Cancels the current password-verified login attempt,
deletes any passkey challenge bound to it, and clears the pre-auth cookie.

### `POST /auth/register/patient`

Public. Rate limited.

```json
{
  "fullName": "Asha Rao",
  "email": "asha@example.com",
  "mobile": "+91 90000 00000",
  "password": "…",
  "confirmPassword": "…"
}
```

- Creates a linked `User` (`role: "patient"`) and `Patient` profile with a
  server-assigned `MV-<year>-<6-digit>` code. The role cannot be chosen by the
  caller.
- Passwords are hashed with bcrypt.
- Response `201`: `{ "patient": { … }, "user": { "id", "email", "name", "role" } }`.
  **No session cookie is set.** The client redirects to `/login` with a success
  message.
- Duplicate email or invalid payloads return `400`, `409`, or `422` as
  appropriate.
- There is no public doctor or admin registration route.

### `POST /auth/logout`

Authenticated. Increments the account's `tokenVersion`, invalidating all
existing sessions for that user, then clears the cookie.

### `GET /auth/me`

Authenticated. Returns the current `{ user, doctor, patient }` triple, where the
role-appropriate profile is populated and the others are `null`.

## WebAuthn / passkeys

Passkeys are **mandatory** for `doctor` and `admin` sign-in after password
verification. All ceremonies use standard WebAuthn; no biometric templates are
collected or stored.

### `POST /auth/webauthn/passkey/options`

Requires the password-verified pre-auth cookie. Not an authenticated session
route.

Returns `{ options, challengeId }` for `startAuthentication`. The server derives
the account and role from the pre-auth transaction; the request body is empty.
The challenge is bound to that transaction.

### `POST /auth/webauthn/passkey/verify`

Requires the same pre-auth cookie. Rate limited.

```json
{ "challengeId": "…", "response": { "id": "…", "rawId": "…", "response": { … } } }
```

Atomically consumes the pre-auth transaction **before** verifying the single-use
challenge, origin, RP ID, credential ownership, assertion, user verification, and
signature counter. Only then sets the normal session cookie and returns
`{ user, doctor, patient: null }`. Success and failure are audited. Replaying a
used transaction or challenge returns `401`.

### `POST /auth/webauthn/enroll/options`

Requires an `enrollment`-purpose pre-auth transaction, created by the password
stage when the account has no active passkey. Returns `{ options, challengeId }`
for `startRegistration`. The challenge is bound to that transaction.

### `POST /auth/webauthn/enroll/verify`

Requires the same `enrollment`-purpose pre-auth transaction.

```json
{ "response": { … }, "friendlyName": "Work laptop" }
```

Verifies the attestation and stores the credential, but **does not issue a
session**. It returns `{ stage: "passkey_required", enrollmentRequired: false,
role, preAuthExpiresAt, credential }` and a fresh authentication transaction.
The user must verify with the new passkey before a session is issued.

### `POST /auth/webauthn/register/options`

Authenticated doctor/admin. Returns `{ options, challengeId }` for
`startRegistration`. Starting a new ceremony invalidates any previous registration
challenge for that account.

### `POST /auth/webauthn/register/verify`

Authenticated doctor/admin.

```json
{ "response": { … }, "friendlyName": "Work laptop" }
```

Consumes the challenge, verifies the attestation, stores only the public key and
metadata, and returns `{ credential }`. Audited as
`auth.webauthn.enroll.success` / `.failed`.

### `GET /auth/webauthn/credentials`

Authenticated doctor/admin. Returns `{ credentials: [...] }` without public keys.

### `DELETE /auth/webauthn/credentials/:id`

Authenticated doctor/admin. Revokes one of the caller's own passkeys. Audited.
The last active passkey cannot be revoked through this endpoint (`409`); use the
operator-assisted recovery script instead.

The former passwordless-only endpoints `/auth/webauthn/login/options` and
`/auth/webauthn/login/verify` were removed.

## Patients (doctor registry)

Patient registry and clinical routes require the `doctor` role. QR card routes
accept `doctor` and `admin`; the controller restricts card management to the
patient's creator or an administrator.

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

Creating a patient also issues an unexpiring QR token (image rendered for this
response only) and a temporary access grant for the creator.

### `GET /patients/:id`

Returns `{ patient, accessExpiresAt, canManageQrCard }`. Writes a
`patient.view` audit entry. `canManageQrCard` is `true` only for the doctor who
created the patient.

### `PATCH /patients/:id`

Multipart (`photo` optional) or JSON. Accepts any subset of patient fields. The
patient creator may update the registry entry.

### `GET /patients/lookup?code=MV-YYYY-NNNNNN`

Doctor only. Normalizes and validates the patient ID before searching.

- Unknown IDs return `404`; malformed IDs return `400`.
- Returns identity-card details (including `photoUrl` when a photo exists).
- **Does not grant clinical access.** The response includes `hasClinicalAccess`.
- If `hasClinicalAccess` is `false`, the doctor must verify the patient's QR token
  (`POST /qr/verify`) or use an existing authorized treatment relationship before
  accessing protected records.

```json
{
  "patient": { "id", "patientCode", "fullName", "photoUrl", "...": "..." },
  "hasClinicalAccess": false,
  "accessExpiresAt": null,
  "canManageQrCard": false
}
```

### `GET /patients/:id/card`

Doctor (patient creator only) or admin. Returns `{ patient, qrImage, issuedAt,
rotated: false }`. Retrieval is idempotent: it re-derives the current token
without rotating or revoking anything. Rate limited. No PNG is stored; the image
is rendered per response.

### `POST /patients/:id/qr/rotate`

Doctor (patient creator only) or admin. Bumps the patient's QR version, revokes
**all** active tokens, then issues one new derived token. Returns `{ qrImage,
issuedAt }`. Rate limited.

### `GET /patients/:id/access`

Returns `{ accessExpiresAt }` for the current doctor, or `null`.

## QR

### `POST /qr/verify`

Doctor only. Rate limited.

```json
{ "token": "mvh2_…" }
```

Response `200`: `{ patient, accessExpiresAt }`. Invalid, revoked, or unknown
tokens return `400`; failures are audited. Verification creates a temporary
access grant (`ACCESS_GRANT_MINUTES`, default 30). The QR token itself does not
expire.

## Patient portal

All routes under `/patient` require the `patient` role. A patient can only read
their own data; cross-patient identifiers return `404`.

### `GET /patient/me`

Returns `{ patient, user }` for the signed-in patient.

### `PATCH /patient/me`

Multipart (`photo` optional) or JSON. Accepts contact and demographic fields
(name, mobile phone, address, emergency contact, blood group, allergies, photo).
The sign-in email cannot be changed here.

### `POST /patient/me/password`

```json
{ "currentPassword": "…", "newPassword": "…", "confirmPassword": "…" }
```

Rotates `tokenVersion`, so other sessions are invalidated.

### `GET /patient/me/card`

Returns `{ patient, qrImage, issuedAt }` for the signed-in patient. Non-rotating;
rate limited to 30 requests per minute.

### `GET /patient/doctors`

Directory of active doctors with `fullName`, `specialization`, and `id`.

### `GET /patient/doctors/:id/slots?date=YYYY-MM-DD`

Returns `{ date, slots }` after applying the doctor's rules, exceptions, and
booked appointments.

### `GET /patient/appointments`

Returns `{ appointments }` for the signed-in patient with populated doctor
summary.

### `POST /patient/appointments`

```json
{ "doctorId": "…", "date": "2026-12-10", "startTime": "09:30", "reason": "…" }
```

Books an available slot. `409` if taken or invalid.

### `POST /patient/appointments/:id/cancel`

Cancels one of the patient's own booked appointments.

### `GET /patient/records`

Returns the patient's own **finalized** records, newest first.

### `GET /patient/records/:id`

Returns `{ record, addenda }` for one of the patient's finalized records.

### `GET /patient/reports`

Returns the patient's own reports.

### `GET /patient/reports/:id/file`

Streams one of the patient's own report files with private headers and an audit
entry.

### `GET /patient/prescriptions`

Returns the patient's own prescriptions.

### `GET /patient/prescriptions/:id/file`

Streams one of the patient's own uploaded prescription files.

### `GET /patient/files/:id`

Authenticated own-file access used for the patient photo and other owned assets.

## Medical records

### `GET /patients/:id/records`

Doctor with patient access. Returns `{ records }` with populated `doctorId`
(`fullName`, `specialization`).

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

Doctor, admin, or patient. Returns `{ record, addenda }`.

- Doctors must have patient access; views are audited.
- Admins may only read `finalized` records (`403` otherwise).
- Patients may only read their own `finalized` records (`404` otherwise).

### `PATCH /records/:id`

Doctor and author only. Drafts only. Accepts a subset of record fields.
Finalized records return `409`.

### `POST /records/:id/finalize`

Doctor and author only. Computes `recordHash` and `prevHash`, sets
`status: "finalized"`, `finalizedAt`, `finalizedBy`, and the per-patient
`chainSequence`. Returns `{ record }`. `409` if already finalized.

### `POST /records/:id/addenda`

Doctor with patient access. Finalized records only.

```json
{ "reason": "Correction reason", "content": "Addendum text" }
```

Response `201`: `{ addendum }` with `addendumHash`, `prevAddendumHash`, and
`chainSequence`.

### `GET /records/:id/audit`

Doctor, admin, or patient (object-level access enforced). Returns `{ entries }`
sorted chronologically. The read itself is audited.

### `GET /records/:id/verify`

Doctor, admin, or patient (object-level access enforced). Requires a finalized
record. Recomputes the patient's record chain up to this record and checks each
addendum hash and chain link.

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

Doctor with patient access. Returns `{ reports }` with populated `doctorId`,
newest first.

### `POST /patients/:id/reports`

Multipart (`file` required). Fields: `category`, `description`, optional
`recordId`. Allowed files: PDF, JPEG, PNG, validated by MIME type and magic
bytes and limited by `MAX_UPLOAD_MB`.

### `GET /reports/:id/file`

Doctor, patient (own), or admin (read-only) with object-level checks. Streams the
stored file and audits the download. Sets `Cache-Control: private, no-store` and
`X-Content-Type-Options: nosniff`.

## Prescriptions

### `GET /patients/:id/prescriptions`

Doctor with patient access. A doctor holding a live QR grant sees all of the
patient's prescriptions; an authoring doctor without a grant sees only the
prescriptions they authored.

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

Doctor, patient (own), or admin (read-only) with object-level checks. Streams the
uploaded prescription.

## Files

### `GET /files/:id`

Doctor, patient (own), or admin. Streams a file the caller may access. Used for
patient photos and as the admin read-only file path. Writes a `file.view` audit
entry. Unknown or cross-patient ids return `404`.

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

### `GET /doctor/profile` / `PATCH /doctor/profile`

Reads or updates the doctor's own profile (name, specialization, phone, bio).
License number changes are not permitted.

### `POST /doctor/password`

```json
{ "currentPassword": "…", "newPassword": "…", "confirmPassword": "…" }
```

Rotates `tokenVersion`.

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

All routes require the `admin` role. Clinical reads are limited to finalized
records; file reads are read-only.

### `GET /admin/overview`

Database-derived totals: doctors, patients, finalized/draft records, reports,
prescriptions, upcoming appointments, active QR tokens, and audit entries.

### `GET /admin/doctors?search=…&page=1&limit=25`

Doctor directory with search and pagination.

### `GET /admin/patients?search=…&page=1&limit=25`

Patient directory with search and pagination.

### `GET /admin/records?page=1&limit=50&status=finalized`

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

### `GET /admin/reports?page=1&limit=25&category=…`

Report overview with patient/doctor summaries and pagination.

### `GET /admin/qr?search=…&status=active|revoked|all&year=…&date=…&dateFrom=…&dateTo=…&sort=newest|oldest&page=1&limit=25`

Lists QR tokens with `tokenPrefix`, status, version, and timestamps. Search matches
patient name or patient code; dates filter `issuedAt`; `sort` selects newest or
oldest first. **`tokenHash` is never returned** and raw tokens cannot be replayed
from the listing.

### `GET /admin/qr/:id/card`

Returns the patient's current `{ patient, qrImage, issuedAt, rotated: false }`
without rotating. Rate limited and audited as `qr.view`.

### `POST /admin/qr/:id/rotate`

Rotates the QR token for the token's patient: bumps the version, revokes all
active tokens, and issues one new one. Returns `{ qrImage, issuedAt }` (rendered
per response).

### `POST /admin/qr/:id/revoke`

Bumps the patient's QR version and revokes all active tokens.

### `GET /admin/appointments?search=…&status=…&date=…&month=…&year=…&dateFrom=…&dateTo=…&sort=newest|oldest&page=1&limit=25`

Appointment monitoring across doctors with patient/doctor search, status and date
filters, sorting, and pagination. A reversed `dateFrom`/`dateTo` range returns
`400`.

### `GET /admin/audit-logs?action=…&resourceType=…&page=1&limit=50`

Read-only audit log viewer. There is no edit or delete endpoint.

### `GET /admin/settings`

Read-only platform settings. Returns operational values only, including
`qrPolicy: "hybrid"`, `qrTokenExpiry: "never"`, and `secretsExposed: false`.
JWT secrets, database URIs, and storage paths are never returned.
