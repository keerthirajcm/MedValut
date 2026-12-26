# Architecture

## Monorepo layout

MedVault uses npm workspaces with two packages:

- `client` (`@medvault/client`) - React single-page application built with Vite.
- `server` (`@medvault/server`) - Express API compiled with TypeScript to
  CommonJS.

Dependencies are installed once at the root and hoisted into a shared
`node_modules`.

```
mv/
  package.json          root scripts and workspaces
  .env                  single backend environment source (gitignored)
  client/               Vite SPA
  server/               Express API
  storage/              private uploads (gitignored)
  docs/                 these documents
```

## Runtime topology

```
Browser (http://localhost:5173)
   │  fetch /api/* (same-origin, httpOnly cookie)
   ▼
Vite dev server ──proxy──▶ Express API (http://localhost:5000)
                              │
                              ├──▶ MongoDB (Mongoose)
                              └──▶ storage/ (streamed files)
```

- The client never talks to MongoDB directly.
- Vite proxies `/api` to the API in development, so the session cookie is
  same-origin.
- The server reads `.env` from the repository root regardless of the workspace
  it starts from (`server/src/config/env.ts`).
- `storage/` is outside the client build output and is not statically served.

## Server structure

| Layer | Location | Responsibility |
| ----- | -------- | -------------- |
| Config | `server/src/config` | Env parsing, Mongo connection, seed connection |
| Routes | `server/src/routes` | URL mapping and middleware composition |
| Middleware | `server/src/middleware` | Auth, RBAC, validation, uploads, rate limits, origin checks, errors |
| Controllers | `server/src/controllers` | Request handling and response shaping |
| Services | `server/src/services` | Access control, QR tokens, storage, slots, record hashing |
| Models | `server/src/models` | Mongoose schemas and invariants |
| Validators | `server/src/validators` | Zod request schemas |
| Utils | `server/src/utils` | JWT, crypto, audit, serializers, file streaming, errors |

Route groups mounted under `/api` (`server/src/routes/index.ts`):

```
/api/health           health
/api/auth             login, patient self-registration, logout, me
/api/patient          patient portal (profile, card, doctors, appointments, own records/reports/prescriptions)
/api/patients         patient registry, card/QR rotation, records/reports/prescriptions
/api/qr               QR verification
/api/records          record read/update/finalize/addenda/audit/verify
/api/doctor           overview, profile, history, availability, slots, appointments
/api/admin            overview, directories, finalized records, reports, QR, appointments, audit logs, settings
/api/                  file streaming routes
```

## Client structure

| Layer | Location | Responsibility |
| ----- | -------- | -------------- |
| Routes | `client/src/routes/AppRoutes.tsx` | Public, doctor, patient, and admin route trees |
| Layouts | `client/src/layouts` | Public shell and role-aware dashboard shell |
| Pages | `client/src/pages` | Public, doctor, patient, and admin screens |
| Components | `client/src/components` | Shared UI, record views, auth guard |
| Services | `client/src/services/api.ts` | Typed fetch wrapper |
| Types | `client/src/types/api.ts` | Domain and response types |
| Hooks | `client/src/hooks/useSession.ts` | Session query and role helpers |

TanStack Query owns server state (caching, invalidation, retries). The session
hook backs `RequireAuth`, which redirects unauthenticated users to `/login` and
keeps roles in separate route trees: `/app/*` for doctors, `/portal/*` for
patients, and `/admin/*` for administrators. Each portal has its own navigation
in `DashboardLayout`; role mismatches redirect to the user's home route.

## Request flow

### Two-stage staff login

1. `POST /api/auth/login` verifies the password, role, and account status.
   Patients receive a normal session. Doctors/admins instead receive
   `stage: "passkey_required"` and a restricted httpOnly `medvault_preauth`
   cookie scoped to `/api`; no session JWT is issued.
2. The pre-auth transaction is stored server-side as a hashed token bound to the
   user, role, `tokenVersion`, purpose, and expiry. `authenticate` ignores it, so
   it cannot call protected APIs.
3. The client requests `/api/webauthn/passkey/options`. The server resolves the
   account from the pre-auth transaction (never from a browser-supplied email or
   role) and stores a challenge bound to that transaction.
4. The client requests `/api/webauthn/passkey/verify`. The server consumes the
   transaction atomically, verifies the challenge/origin/RP ID/credential/
   signature/user verification/counter, and only then sets the session cookie.
5. Accounts with zero passkeys receive an enrolment-scoped transaction instead.
   Login-time enrolment creates a credential but still does not issue a session;
   it starts a fresh authentication transaction so the new passkey must verify.

### Authenticated API call

1. The browser sends `/api/...` with the session httpOnly cookie
   (`medvault_session`, or `__Host-medvault_session` in production).
2. `authenticate` verifies the JWT and reloads the user, checking status, role,
   and `tokenVersion`.
3. `requireRole` rejects users whose role is not allowed.
4. Zod validation normalizes bodies/queries.
5. The controller calls services/models and writes audit entries where relevant.
6. Responses serialize `_id` to `id` and normalize optional fields to `null`.
7. Errors flow to the centralized handler, which hides internals in production.

### QR card issuance and access grant

1. The QR service derives the raw token in memory as
   `HMAC-SHA256(QR_TOKEN_SECRET, "medvault:qr:v1:<patientId>:<version>")`.
2. It stores only the SHA-256 hash, prefix, version, and scheme on `QrToken`, and
   renders a PNG data URL for the current response. The raw token and image are
   never persisted.
3. Retrieval (`GET /patient/me/card`, `GET /patients/:id/card`,
   `GET /admin/qr/:id/card`) is idempotent and does not rotate. Rotation
   (`POST /patients/:id/qr/rotate`, `POST /admin/qr/:id/rotate`) and revocation
   bump `Patient.qrTokenVersion`, revoke active rows, and force re-derivation.
4. A doctor submits a scanned token (camera or manual entry) to
   `POST /api/qr/verify`. `verifyQrToken` hashes the submitted value and looks up
   a matching **active** row. Tokens have no expiry; only `status` and the
   patient's current version matter.
5. On success, `grantPatientAccess` creates an `AccessGrant` with the configured
   expiry (default and maximum 30 minutes).
6. The patient is returned to the client immediately.
7. Subsequent patient/record/file requests pass `assertPatientAccess`, which
   accepts access if the doctor created the patient, has an unexpired grant, or
   has authored a record for the patient. An appointment alone does not grant
   access. Requests for a specific record/report/prescription also require the
   doctor to be its author or to hold a live grant.

### WebAuthn passkey flow

1. A signed-in doctor/admin requests registration options. The server creates a
   single-use challenge bound to their account and stores it with an expiry.
2. The browser calls `navigator.credentials.create`; the server verifies the
   attestation, origin, RP ID, and user verification, then stores the public key
   and credential metadata. No biometric data is transmitted.
3. Staff sign-in starts with password verification, which creates a short-lived
   pre-auth transaction. `POST /auth/webauthn/passkey/options` derives the account
   and allow-listed credentials from that transaction.
4. `POST /auth/webauthn/passkey/verify` atomically consumes the transaction,
   consumes the bound challenge, verifies the assertion and signature counter, and
   only then issues the normal session cookie.
5. Existing staff accounts with no passkey use `/enroll/options` and
   `/enroll/verify`. Successful enrolment does not create a session; it starts a
   new authentication transaction so the new credential must verify.
6. Starting a new ceremony invalidates the previous challenge. Enrolment,
   sign-in, revocation, and operator recovery are audited.

### Patient self-registration

1. The public registration form posts to `POST /api/auth/register/patient`.
2. The server assigns `role: "patient"`, hashes the password, and creates a
   linked `User` + `Patient` with a generated `MV-<year>-<6-digit>` code.
3. No session cookie is issued. The client redirects to `/login` with a success
   banner and the email prefilled.

### Record finalization

1. A draft record is created by a doctor (`POST /patients/:id/records`).
2. The author may edit it while it is a draft.
3. `POST /records/:id/finalize` loads the patient's latest finalized hash,
   computes the new hash over canonical content plus `prevHash`, and sets
   `status: "finalized"`.
4. Mongoose pre-hooks reject later updates/deletes of finalized records.
5. Corrections happen through append-only addenda, each hashing the finalized
   record hash.

## Storage

`storage.service.ts`:

- Validates MIME type against an allowlist and checks magic bytes.
- Computes a SHA-256 checksum and writes a UUID-named file under
  `storage/<ownerType>/`.
- Persists a `FileAsset` row with owner type, patient, uploader, and metadata.
- Files are streamed with `Cache-Control: private, no-store` and
  `X-Content-Type-Options: nosniff` through authenticated endpoints only.

## Availability and slots

`slot.service.ts` is pure logic: it converts times to minutes, validates dates,
generates slots from weekly rules, subtracts exceptions, and filters out already
booked appointments. Controllers persist rules/exceptions and enforce access.

## Error and health model

- The API boots without MongoDB, retries every 5 seconds, and exposes the live
  database state at `/api/health`.
- Operational errors use `HttpError` with a status and optional details.
- Duplicate key errors map to a safe client message.
- Multer errors map to `413` (size) or `400` (other upload problems).
