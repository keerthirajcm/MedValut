# MedVault

MedVault is a QR-assisted digital healthcare platform with three separate
portals:

- **Doctor workspace** - register patients, scan identity QR codes, manage
  clinical records, reports, prescriptions, availability, and appointments.
- **Patient portal** - self-registration, own profile, finalized records,
  reports, prescriptions, appointments, and identity card.
- **Administration console** - database-derived oversight of doctors, patients,
  finalized records, reports, QR tokens, appointments, and audit logs.

A doctor who authored a record keeps permanent access to it. Any other doctor
must scan the patient's QR code to obtain a temporary 30-minute access grant
(configurable through `ACCESS_GRANT_MINUTES`). QR tokens themselves never expire
automatically: they stay valid until the creating doctor or an administrator
rotates or revokes them.

The repository is an npm-workspaces monorepo with a React/TypeScript client and
an Express/TypeScript API backed by MongoDB.

## Feature inventory

### Authentication and roles

- Login page offers **Doctor**, **Patient**, and **Admin** sign-in.
- Public patient self-registration with full name, email, mobile, password, and
  password confirmation.
- Self-registration always creates a server-assigned `patient` account; there is
  no public doctor or admin registration route.
- Registration does **not** start a session. The client redirects to `/login`
  with a success message and the new email prefilled.
- Passwords are hashed with bcrypt (12 rounds). Sessions use an httpOnly JWT
  cookie, and logout invalidates existing sessions by bumping `tokenVersion`.
- Every authenticated request reloads the user and verifies status, role, and
  token version. Frontend role claims are never trusted.
- Doctors and administrators must complete a **mandatory WebAuthn passkey second
  factor** after password verification (platform or roaming authenticators). The
  password stage creates only a short-lived, restricted pre-auth transaction; a
  session is issued only after the bound passkey ceremony succeeds. The server
  stores only the public key, uses single-use expiring challenges, requires user
  verification, and checks the signature counter. Passkey enrolment, sign-in,
  failure, revocation, and operator-assisted recovery are audited. No custom
  facial recognition or biometric templates are used.

### Doctor module

- Dashboard overview: accessible patient count, finalized records, upcoming
  appointments, stored reports, and recent activity.
- Patient registry: create, search, view, and update patients. Each patient gets
  a human-readable code (`MV-<year>-<6-digit sequence>`) and an optional photo.
- QR scanner with camera scanning (`@zxing/browser`) and manual token entry.
- Treatment history across every patient the doctor can access.
- Doctor profile and password settings.
- Weekly availability rules, date exceptions, derived bookable slots, and
  appointment booking/cancellation.

### Patient module

- Self-registration and sign-in from the shared login page.
- Portal navigation: Overview, My Profile, Medical Records, Reports,
  Prescriptions, Appointments, Identity Card, Settings, Logout.
- Patients view only their own **finalized** records and their own reports and
  prescriptions.
- Patients maintain contact and demographic details, replacing the sign-in email
  is intentionally not supported.
- Patients download their own identity card and book or cancel appointments
  against a doctor's published slots.
- Password change rotates the current session and invalidates other sessions.

### Patient identity card and QR policy

- Identity card shows photo, demographics, blood group, allergies, emergency
  contact, patient code, and a downloadable QR PNG.
- `mvh2_...` tokens are derived deterministically with HMAC-SHA256 from
  `QR_TOKEN_SECRET`, the patient id, and a patient-scoped token version. Only the
  SHA-256 hash and a short display prefix are stored; raw tokens are never
  persisted, logged, or returned by list endpoints.
- QR images are rendered **on demand** for the current response. No PNG data URL
  is stored in MongoDB or on disk.
- **Retrieval** (patient, creating doctor, administrator) is idempotent: it
  re-derives the current active token without revoking or rotating anything.
- **Rotation** is limited to the creating doctor or an administrator. It bumps the
  patient's `qrTokenVersion`, revokes every active token row, and issues one new
  derived token. Previously printed cards stop working.
- **Revocation** is limited to administrators and likewise bumps the version and
  revokes all active tokens.
- QR tokens have **no automatic expiry**. Only status (`active` / `revoked`)
  governs validity.
- Verification grants a scanning doctor a temporary access grant
  (`ACCESS_GRANT_MINUTES`, default 30). The grant expires through a MongoDB TTL
  index; the QR token does not.

### Medical records

- Draft records editable by their author.
- Finalization computes a SHA-256 hash over canonical record content and links
  it to the patient's previous finalized hash, forming a per-patient chain.
- Finalized records are immutable: application guards block updates, deletes,
  replacements, and bulk writes. Corrections use append-only addenda with a
  required reason.
- Addenda form their own hash chain and reference the finalized record hash.
- `GET /api/records/:id/verify` recomputes the chain and detects direct database
  tampering of clinical fields.
- Full per-record audit trail (create, update, finalize, addendum, file views,
  QR events, verification).
- Finalization uses a conditional update plus a partial unique chain index. When
  MongoDB supports transactions (replica set/sharded cluster) it uses them;
  standalone MongoDB falls back to the documented retry path.

### Reports and prescriptions

- Report uploads (PDF, JPEG, PNG) validated by declared MIME type and magic
  bytes, with `MAX_UPLOAD_MB` enforcement.
- Report categories: X-ray, MRI, CT Scan, Ultrasound, ECG, Blood Test, Other.
- Reports and prescriptions are append-only and stored under private `storage/`.
- Files are served only through authenticated endpoints that check patient,
  author, live QR grant, or admin access and write a `file.view` /
  `report.download` / `prescription.download` audit entry.
- Responses set `Cache-Control: private, no-store`, `X-Content-Type-Options:
  nosniff`, an explicit content type, and an attachment/inline disposition.
- DICOM is not supported by the existing repository and was not added; there was
  no DICOM handling to preserve.

### Availability and appointments

- Weekly availability rules (weekday, start/end time, slot length).
- Dated exceptions (all-day or partial blocks).
- Derived bookable slots subtract exceptions and booked appointments.
- Patient booking and cancellation; doctors may also book for accessible
  patients.
- A partial unique index on `{doctorId, date, startTime}` where
  `status: "booked"` prevents double booking at the database level.

### Administration

- Database-derived overview statistics: doctors, patients, finalized/draft
  records, reports, prescriptions, upcoming appointments, active QR tokens, and
  audit entries.
- Doctor and patient directories with search and pagination.
- Read-only finalized records only, including hashes, predecessor hash, addenda,
  and audit trail. Drafts are not exposed.
- Report overview with authenticated file access.
- QR management: search by patient name or ID, filter active / replaced
  (rotated) / revoked tokens, filter and sort by issue date, paginate, inspect a
  patient's active card, rotate, and revoke. Hashes and raw tokens are never
  returned.
- Appointment monitoring: search by patient name/ID or doctor, filter by status,
  exact date, month, year, or custom range, sort newest/oldest, and paginate.
- Read-only audit log viewer with action/resource filters.
- Read-only settings view. Secrets, database credentials, and storage paths are
  never returned.

## Project structure

```
mv/
  client/                      React + TypeScript + Vite + Tailwind CSS
    src/
      components/              Shared UI, record views, auth guard
      hooks/                   Session hook
      layouts/                 Public and dashboard shells
      pages/                   Public, doctor, patient, and admin pages
      routes/                  Route tree
      services/                Typed API client
      styles/                  Tailwind theme and globals
      types/                   Shared API/domain types
      utils/                   Formatting and reference helpers
  server/                      Express + TypeScript API
    src/
      config/                  Environment, DB connection, seed connection
      controllers/             Request handlers by domain
      middleware/              Auth, RBAC, validation, uploads, rate limits
      models/                  Mongoose models
      routes/                  API route mounting
      scripts/                 Seed and chain-verification scripts
      services/                Access, QR, storage, slots, record hashing
      utils/                   Audit, crypto, JWT, serializers, errors
      validators/              Zod request schemas
    tests/                     Vitest suites (isolated test databases)
  docs/                        Architecture, data model, API, security, status
  storage/                     Private uploads (gitignored)
  backup-pre-repair/           Source backup taken before the repair pass
  .env.example                 Environment template
  package.json                 npm workspaces root
```

## Prerequisites

- **Node.js** `>= 20.19.0` (developed against Node 26)
- **npm** `>= 10`
- **MongoDB** Community Server 7+ / 8+ running locally, or a MongoDB connection
  string you control

Git is recommended but not required to run the app.

## Installation

From the repository root:

```bash
npm install
```

Create your local environment file:

```powershell
# PowerShell
Copy-Item .env.example .env
```

```bash
# macOS / Linux
cp .env.example .env
```

Then edit `.env`:

- Set a real `JWT_SECRET` of at least 32 characters. Generate one with:
  ```bash
  node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
  ```
- Choose strong seed credentials (`SEED_ADMIN_PASSWORD`, `SEED_DOCTOR_PASSWORD`).
- Adjust `MONGODB_URI` if your database is not on `127.0.0.1:27017`.

## Configure MongoDB

The default connection string is:

```
mongodb://127.0.0.1:27017/medvault
```

**Option A - Windows service**

```powershell
Start-Service MongoDB
```

**Option B - run `mongod` manually**

```powershell
mkdir C:\data\db -Force
mongod --dbpath C:\data\db --port 27017
```

**Option C - MongoDB Atlas**

Replace `MONGODB_URI` in `.env` with your Atlas connection string. Never commit
that string.

The API starts even when MongoDB is unavailable. It logs the failure, retries
every 5 seconds, and reports its basic state at `GET /api/health`.

## Seed the database

With MongoDB reachable:

```bash
npm run seed
```

The seed script upserts an admin and a doctor account from the `SEED_*` values
in `.env`. It is safe to re-run; existing accounts are updated and their session
tokens are invalidated. Patients are not seeded; use the login page's patient
registration link.

Existing installations that still contain legacy `mvh1_` QR rows should run the
idempotent repair once. It revokes (never deletes) legacy/duplicate active rows and
issues one current derived card per patient:

```bash
npm run repair:qr
```

The default local values in `.env.example` (change them before real use):

| Role   | Email                  | Password        |
| ------ | ---------------------- | --------------- |
| Admin  | `admin@medvault.local` | `Admin!2345`    |
| Doctor | `doctor@medvault.local`| `Doctor!2345`   |

The seed doctor has license `MV-DOC-0001` and specialization General Medicine.

## Run the application

Use two terminals from the repository root:

```bash
# Terminal 1 - API on http://localhost:5000
npm run dev:server

# Terminal 2 - client on http://localhost:5173
npm run dev:client
```

Open `http://localhost:5173`. The login page offers Doctor, Patient, and Admin
sign-in plus a patient registration link. Vite proxies `/api/*` to
`http://localhost:5000` during development.

### Health check

```bash
curl http://localhost:5000/api/health
```

```json
{
  "status": "ok",
  "service": "medvault-api"
}
```

The public response intentionally omits environment, database, and uptime details.

## Scripts

| Command                | Where | Purpose                                      |
| ---------------------- | ----- | -------------------------------------------- |
| `npm run dev:client`   | root  | Start the Vite dev server                    |
| `npm run dev:server`   | root  | Start the API with hot reload (`tsx`)        |
| `npm run build`        | root  | Build client and compile server              |
| `npm run typecheck`    | root  | Type-check both workspaces                   |
| `npm test`             | root  | Run server security/integrity tests          |
| `npm run start:server` | root  | Run the compiled API from `server/dist`      |
| `npm run seed`         | root  | Upsert seed admin/doctor accounts            |
| `npm run repair:qr`    | root  | Migrate legacy QR rows and align indexes     |
| `npm run verify:chain` | root  | Recompute record/addendum hash chains        |

Workspace-level equivalents are also available, for example
`npm run build --workspace @medvault/server`.

### Tests

`npm test` runs the Vitest suite. Hash, validation, origin, and health tests run
without a database. Database-backed suites use dedicated databases such as
`medvault-test`, `medvault-test-flow`, `medvault-test-qr`, and
`medvault-test-clinical` on `127.0.0.1:27017`, and skip themselves when MongoDB
is not reachable. They never touch the real `medvault` database.

Coverage includes:

- patient registration, duplicate/invalid payload handling, and no public
  doctor/admin registration;
- login for all roles, logout invalidation, unauthenticated rejection, and role
  isolation;
- QR retrieval/rotation/revocation matrices, tokens beyond 30 minutes, and no
  stored token hashes or images in responses;
- record draft/finalize/immutability/addenda/hash-chain/tamper detection;
- report MIME/magic-byte/size validation and private cross-patient streaming;
- appointment booking, cancellation, and database-level double-booking
  prevention;
- admin overview, directories, read-only finalized records, reports,
  appointments, audit logs, and secret-free settings.

## Environment variables

| Variable               | Required | Default                              | Description                               |
| ---------------------- | -------- | ------------------------------------ | ----------------------------------------- |
| `NODE_ENV`             | No       | `development`                        | Runtime environment                       |
| `PORT`                 | No       | `5000`                               | API HTTP port                             |
| `MONGODB_URI`          | No       | `mongodb://127.0.0.1:27017/medvault` | MongoDB connection string                 |
| `CLIENT_ORIGIN`        | No       | `http://localhost:5173`              | Allowed CORS origin(s), comma-separated   |
| `JWT_SECRET`           | **Yes**  | -                                    | Session signing secret, 32+ characters    |
| `ACCESS_GRANT_MINUTES` | No       | `30`                                 | Temporary QR access grant lifetime (1-1440 minutes); QR tokens do not expire |
| `MAX_UPLOAD_MB`        | No       | `10`                                 | Max upload size (1-50 MB)                 |
| `SEED_ADMIN_*`         | Seed     | -                                    | Admin name/email/password                 |
| `SEED_DOCTOR_*`        | Seed     | -                                    | Doctor name/email/password/license        |

The API loads `.env` from the repository root regardless of the workspace it is
started from. `JWT_SECRET` is mandatory and the API refuses to start without a
valid value.

## API overview

All routes are prefixed with `/api`. Authentication uses an httpOnly,
`SameSite=Strict` cookie (`medvault_session`, or `__Host-medvault_session` in
production).

| Group      | Representative routes                                                                 |
| ---------- | ------------------------------------------------------------------------------------- |
| Health     | `GET /health`                                                                         |
| Auth       | `POST /auth/login`, `POST /auth/register/patient`, `POST /auth/logout`, `GET /auth/me` |
| Patients   | `GET/POST /patients`, `GET/PATCH /patients/:id`, `GET /patients/:id/card`, `POST /patients/:id/qr/rotate` |
| Patient portal | `GET/PATCH /patient/me`, `POST /patient/me/password`, `GET /patient/me/card`, `GET /patient/doctors`, `GET /patient/doctors/:id/slots`, `GET/POST /patient/appointments`, `POST /patient/appointments/:id/cancel`, own records/reports/prescriptions |
| QR         | `POST /qr/verify`, `GET /patients/:id/access`                                          |
| Records    | `GET/POST /patients/:id/records`, `GET/PATCH /records/:id`, `POST /records/:id/finalize`, `POST /records/:id/addenda`, `GET /records/:id/audit`, `GET /records/:id/verify` |
| Reports    | `GET/POST /patients/:id/reports`, `GET /reports/:id/file`                              |
| Prescriptions | `GET/POST /patients/:id/prescriptions`, `POST /patients/:id/prescriptions/upload`, `GET /prescriptions/:id/file` |
| Doctor     | `GET /doctor/overview`, `GET /doctor/history`, `GET/PATCH /doctor/profile`, `POST /doctor/password`, availability/slots/appointments routes |
| Files      | `GET /files/:id` (doctor, patient, admin)                                              |
| Admin      | `GET /admin/overview`, doctors/patients/records/reports/qr/appointments/audit-logs/settings, `POST /admin/qr/:id/rotate`, `POST /admin/qr/:id/revoke` |

See [`docs/api.md`](docs/api.md) for request/response shapes.

## Security model

- Helmet security headers, CORS allowlist, and strict origin checks on mutations.
- httpOnly, `SameSite=Strict` JWT session cookie with server-side token version
  checks; logout and re-seeding invalidate sessions.
- bcrypt password hashing (12 rounds).
- Zod validation for bodies and queries, centralized error handling, 1 MB JSON
  body limit.
- Rate limits on login/registration, QR verification, QR card operations, and
  uploads.
- Uploads validated by MIME type **and** magic bytes; stored privately under
  `storage/` and streamed only through authorized endpoints with integrity
  re-checks.
- HMAC-SHA256-derived QR tokens stored only as SHA-256 hashes, with no raw token
  and no rendered QR image persisted or logged. Images are generated per response
  and each derivation/rotation is audited.
- Access policy: authored records/reports/prescriptions are permanent for the
  authoring doctor; other doctors need a live QR grant. Patient creation alone
  does not expose other doctors' clinical data.
- Finalized records and addenda are append-only; audit logs are never edited.
- Admin clinical access is read-only and limited to finalized records, with
  authenticated read-only file access.
- Patients can read only their own clinical data and finalized records.

See [`docs/security.md`](docs/security.md) for details.

## Documentation

- [`docs/architecture.md`](docs/architecture.md) - system design and request flow
- [`docs/data-model.md`](docs/data-model.md) - Mongoose models and invariants
- [`docs/api.md`](docs/api.md) - endpoint reference
- [`docs/security.md`](docs/security.md) - threat model and controls
- [`docs/implementation-status.md`](docs/implementation-status.md) - completed
  work, test evidence, known limitations, and remaining items
- [`PROJECT_COMPLETION_STATUS.md`](PROJECT_COMPLETION_STATUS.md) - current
  module-by-module completion audit mapped to the delivery phases

## Current scope and limitations

Implemented: three-role authentication, patient self-registration and portal,
doctor workspace, patient registry, identity card and hybrid QR access, medical
records with finalization/addenda/hash-chain verification, private report and
prescription uploads, availability and appointments, and the read-only admin
oversight console.

Not implemented / intentionally deferred:

- Email delivery, password reset, SMS/TOTP multi-factor authentication, and
  account lockout. (Mandatory WebAuthn/passkey second factor for doctor and admin
  accounts **is** implemented; patients use password sign-in only.)
- Per-device session listing; logout revokes every session for the account.
- DICOM ingestion or conversion.
- Production deployment, observability, external audit anchoring, and backup
  automation.

## Troubleshooting

- **API keeps logging database errors** - MongoDB is not reachable. Start it or
  fix `MONGODB_URI`; the API retries every 5 seconds.
- **Login fails after re-seeding** - the seed script bumps `tokenVersion`, which
  invalidates old cookies. Sign in again.
- **Uploads rejected** - confirm the file is a real PDF/JPEG/PNG within
  `MAX_UPLOAD_MB`; a renamed file fails the magic-byte check.
- **Another doctor cannot see a record** - temporary access requires scanning the
  patient's current QR card. Authored records remain permanently visible to the
  author.
- **An old printed QR card still works** - retrieval does not rotate. Only an
  explicit rotation or revocation invalidates previously issued tokens.
#   M e d V a l u t  
 