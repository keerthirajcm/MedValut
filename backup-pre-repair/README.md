# MedVault

MedVault is a QR-based digital healthcare management platform. A doctor can
register a patient, issue a tamper-evident identity card with a rotating QR
code, and maintain an append-only clinical record. Another doctor can scan the
patient's QR to gain short-lived treatment access. Report files and
prescriptions stay in private storage and are streamed only to authorized
clinicians. Records, addenda, and audit entries are hash-chained so finalized
clinical data cannot be silently edited.

The repository is an npm workspaces monorepo with a React/TypeScript client and
an Express/TypeScript API backed by MongoDB.

## Feature inventory

### Doctor module

- Sign in / sign out with an httpOnly session cookie.
- Dashboard overview: accessible patient count, finalized records, upcoming
  appointments, stored reports, and recent activity.
- Patient registry: create, search, view, and update patients. Each patient gets
  a human-readable code (`MV-<year>-<sequence>`) and an optional photo.
- Treatment history across every patient the doctor can access.

### Patient identity card and QR

- On-screen identity card with photo, demographics, blood group, allergies,
  emergency contact, patient code, and a downloadable QR PNG.
- Opaque `mvh1_…` QR tokens. Only a SHA-256 hash and the rendered PNG are stored,
  never the raw token.
- Rotating tokens: issuing a new token revokes the previous active one. One
  active token per patient is enforced by a partial unique index.
- Card retrieval and rotation are limited to the patient's creator or an
  administrator.
- Active tokens do not expire automatically; they remain valid until rotated or
  the patient is deleted.
- QR verification grants the scanning doctor a time-boxed access grant
  (`ACCESS_GRANT_MINUTES`, default 30) that expires automatically through a
  MongoDB TTL index. Appointment-only doctors must scan again after it expires.
- Camera-based scanning (`@zxing/browser`) plus manual token entry.

### Medical records

- Draft records editable by their author.
- Finalization computes a SHA-256 hash over canonical record content and links
  it to the patient's previous finalized hash, forming a per-patient chain.
- Mongoose pre-hooks reject updates and deletes of finalized records.
- Addenda are append-only, hash the finalized record hash, and preserve the
  original content.
- Full per-record audit trail (create, update, finalize, addendum, file views,
  QR events).

### Reports and prescriptions

- Report uploads (PDF, JPEG, PNG) validated by MIME type and magic bytes, stored
  under `storage/` outside the public web root.
- Report categories: X-ray, MRI, CT Scan, Ultrasound, ECG, Blood Test, Other.
- Manual prescriptions (structured medicines) and uploaded prescription files.
- Files are served only through authenticated endpoints that check doctor access
  and write a `file.view` audit entry.

### Availability and appointments

- Weekly availability rules (weekday, start/end time, slot length).
- Dated exceptions (all-day or partial blocks).
- Derived bookable slots that subtract existing appointments and exceptions.
- Appointment booking and listing for accessible patients.

### Administration

- Read-only admin console that lists **finalized** medical records only.
- Record detail shows patient/doctor context, record hash, predecessor hash,
  addenda, and the audit trail.
- Admins cannot edit, finalize, or delete clinical data.
- Admins may retrieve or rotate a patient's QR identity card.

## Project structure

```
mv/
  client/                      React + TypeScript + Vite + Tailwind CSS
    src/
      components/              Shared UI, record views, auth guard
      hooks/                   Session hook
      layouts/                 Public and dashboard shells
      pages/                   Public, doctor, and admin route pages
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
      scripts/                 Seed script
      services/                Access, QR, storage, slots, record hashing
      utils/                   Audit, crypto, JWT, serializers, errors
      validators/              Zod request schemas
  docs/                        Architecture, data model, API, security docs
  storage/                     Private uploads (gitignored)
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
every 5 seconds, and reports the current state at `GET /api/health`.

## Seed the database

With MongoDB reachable:

```bash
npm run seed
```

The seed script upserts an admin and a doctor account from the `SEED_*` values
in `.env`. It is safe to re-run; existing accounts are updated and their session
tokens are invalidated.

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

Open `http://localhost:5173`, then sign in as the doctor at `/login` or as the
admin. Vite proxies `/api/*` to `http://localhost:5000` during development.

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
| `npm run verify:chain` | root  | Recompute record/addendum hash chains        |

Workspace-level equivalents are also available, for example
`npm run build --workspace @medvault/server`.

### Tests

`npm test` runs the Vitest suite. Hash, validation, origin, and health tests run
without a database. The record-integrity tests use a dedicated
`medvault-test` database on `127.0.0.1:27017` and skip themselves when MongoDB
is not reachable. CI starts a MongoDB service so the full suite runs there.

## Environment variables

| Variable               | Required | Default                              | Description                               |
| ---------------------- | -------- | ------------------------------------ | ----------------------------------------- |
| `NODE_ENV`             | No       | `development`                        | Runtime environment                       |
| `PORT`                 | No       | `5000`                               | API HTTP port                             |
| `MONGODB_URI`          | No       | `mongodb://127.0.0.1:27017/medvault` | MongoDB connection string                 |
| `CLIENT_ORIGIN`        | No       | `http://localhost:5173`              | Allowed CORS origin(s), comma-separated   |
| `JWT_SECRET`           | **Yes**  | -                                    | Session signing secret, 32+ characters    |
| `ACCESS_GRANT_MINUTES` | No       | `30`                                 | QR access grant lifetime (1-1440 minutes) |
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
| Auth       | `POST /auth/login`, `POST /auth/logout`, `GET /auth/me`                               |
| Patients   | `GET/POST /patients`, `GET/PATCH /patients/:id`, `GET /patients/:id/card`              |
| QR         | `POST /qr/verify`, `POST /patients/:id/qr/rotate`, `GET /patients/:id/access`         |
| Records    | `GET/POST /patients/:id/records`, `GET/PATCH /records/:id`, `POST /records/:id/finalize`, `POST /records/:id/addenda`, `GET /records/:id/audit`, `GET /records/:id/verify` |
| Reports    | `GET/POST /patients/:id/reports`, `GET /reports/:id/file`                              |
| Prescriptions | `GET/POST /patients/:id/prescriptions`, `POST /patients/:id/prescriptions/upload`, `GET /prescriptions/:id/file` |
| Doctor     | `GET /doctor/overview`, `GET /doctor/history`, `GET /doctor/availability`, `PUT /doctor/availability/rules`, `GET /doctor/slots`, `GET/POST /doctor/appointments`, exception routes |
| Files      | `GET /files/:id`                                                                      |
| Admin      | `GET /admin/records`, `GET /admin/records/:id`                                        |

See [`docs/api.md`](docs/api.md) for request/response shapes.

## Security model

- Helmet security headers, CORS allowlist, and strict origin checks on mutations.
- httpOnly, `SameSite=Strict` JWT session cookie with server-side token version
  checks; logout and re-seeding invalidate sessions.
- bcrypt password hashing (12 rounds).
- Zod validation for bodies and queries, centralized error handling, 1 MB JSON
  body limit.
- Rate limits on login, QR verification, and uploads.
- Uploads validated by MIME type **and** magic bytes; stored privately under
  `storage/` and streamed only through authorized endpoints.
- Opaque QR tokens stored only as SHA-256 hashes; the rendered card image is
  stored as a PNG data URL.
- Patient access is limited to the creator, a current QR access grant, or a
  doctor who has authored a record for that patient. Appointments alone do not
  grant access.
- Finalized records and addenda are append-only; audit logs are never edited.
- Admin clinical access is read-only and limited to finalized records; admins
  may also retrieve or rotate patient QR cards.

See [`docs/security.md`](docs/security.md) for details.

## Documentation

- [`docs/architecture.md`](docs/architecture.md) - system design and request flow
- [`docs/data-model.md`](docs/data-model.md) - Mongoose models and invariants
- [`docs/api.md`](docs/api.md) - endpoint reference
- [`docs/security.md`](docs/security.md) - threat model and controls

## Current scope and limitations

Implemented: authentication, doctor workspace, patient registry, identity card
and QR access, medical records with finalization/addenda/audit, private report
uploads, prescriptions, availability and appointments, and the read-only admin
finalized-record view.

Not implemented / intentionally deferred:

- Patient-facing dashboard or portal.
- Broader admin dashboards beyond the read-only finalized-record view.
- Registration, password reset, multi-factor authentication, and email delivery.
- Production deployment, observability, and backup automation.

## Troubleshooting

- **API keeps logging database errors** - MongoDB is not reachable. Start it or
  fix `MONGODB_URI`; the API retries every 5 seconds.
- **Login fails after re-seeding** - the seed script bumps `tokenVersion`, which
  invalidates old cookies. Sign in again.
- **Uploads rejected** - confirm the file is a real PDF/JPEG/PNG and within
  `MAX_UPLOAD_MB`.
- **QR scan grants no access** - tokens rotate on reissue; scan the newest card,
  and confirm the grant has not expired.


opencode -s ses_dcd0ebf1affem0PHsHdh1un7cI 