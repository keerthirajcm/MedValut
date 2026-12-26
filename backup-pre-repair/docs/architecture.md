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
/api/health      health
/api/auth        login, logout, me
/api/patients    patient registry, card, records, reports, prescriptions
/api/qr          QR verification
/api/records     record read/update/finalize/addenda/audit
/api/doctor      overview, history, availability, slots, appointments
/api/admin       finalized-record read-only views
/api/             file streaming routes
```

## Client structure

| Layer | Location | Responsibility |
| ----- | -------- | -------------- |
| Routes | `client/src/routes/AppRoutes.tsx` | Public, doctor, and admin route tree |
| Layouts | `client/src/layouts` | Public shell and dashboard shell |
| Pages | `client/src/pages` | Route-level screens |
| Components | `client/src/components` | Shared UI, record views, auth guard |
| Services | `client/src/services/api.ts` | Typed fetch wrapper |
| Types | `client/src/types/api.ts` | Domain and response types |
| Hooks | `client/src/hooks/useSession.ts` | Session query and role helpers |

TanStack Query owns server state (caching, invalidation, retries). The session
hook backs `RequireAuth`, which redirects unauthenticated users to `/login` and
keeps roles in separate route trees (`/app/*` for doctors, `/admin/*` for
admins).

## Request flow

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

### QR access grant

1. A doctor submits a scanned token to `POST /api/qr/verify`.
2. `verifyQrToken` hashes the token and looks up the active stored hash.
3. On success, `grantPatientAccess` creates an `AccessGrant` with an expiry.
4. The patient is returned to the client immediately.
5. Subsequent patient/record/file requests pass `assertPatientAccess`, which
   accepts access if the doctor created the patient, has an unexpired grant, or
   has authored a record for the patient. An appointment alone does not grant
   access.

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
