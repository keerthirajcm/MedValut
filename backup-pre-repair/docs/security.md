# Security Model

MedVault handles clinical data, so the design favors short-lived QR grants,
private-by-default storage, and tamper-evident records. This document describes
the implemented controls and their limits.

## Threat model (summary)

Primary concerns:

- Unauthorized access to patient identity and clinical data.
- Replay or forgery of patient QR codes.
- Silent modification of finalized clinical records.
- Path traversal or content-type abuse through uploads.
- Session theft or privilege escalation between roles.
- Exposure of secrets or uploaded files.

Out of scope for the current implementation: regulatory certification, formal
penetration testing, patient self-service authentication, and production
hardening (TLS termination, WAF, backups, monitoring).

## Authentication

- Passwords are hashed with bcrypt at 12 rounds (`utils/crypto.ts`).
- Login compares the submitted role against the stored role and requires
  `status: "active"`. Failures are audited without revealing which factor was
  wrong.
- Sessions are JWTs signed with `JWT_SECRET` (minimum 32 characters, required at
  boot) and delivered as an httpOnly cookie:
  - `httpOnly: true`
  - `sameSite: "strict"`
  - `secure` in production
  - 12-hour expiry
- Every authenticated request reloads the user and verifies `status`, `role`,
  and `tokenVersion`. Bumping `tokenVersion` invalidates all existing sessions.
- Logout increments `tokenVersion` before clearing the cookie, so a copied
  token cannot be reused.
- Unknown accounts are compared against a dummy bcrypt hash to reduce login
  timing differences. Passwords are limited to bcrypt's 72-byte boundary.
- JWTs pin the `HS256` algorithm and are checked with an issuer and audience.

### Known limitation

There is no per-device session list yet: logout revokes every active session
for the account, not just the device that logged out.

## Authorization

Two roles:

| Role | Capabilities |
| ---- | ------------ |
| `doctor` | Full workspace for accessible patients: registry, QR, records, reports, prescriptions, availability, appointments |
| `admin` | Read-only access to **finalized** records and their audit trail; may retrieve or rotate patient QR cards |

Route groups apply `authenticate` then `requireRole`. Controllers add
object-level checks (for example, only the authoring doctor may edit or finalize
a draft).

## Patient access control

A doctor may access a patient when at least one is true
(`services/access.service.ts`):

1. The doctor created the patient (`patient.createdBy`).
2. The doctor has an unexpired, non-revoked `AccessGrant`.
3. The doctor has authored at least one medical record for the patient.

Appointments do not grant access. A doctor linked to the patient only by an
appointment must scan the patient's QR code to obtain a current grant.

`assertPatientAccess` is called before reading or mutating patient-scoped data
and before streaming files. QR scans create a grant with
`expiresAt = now + ACCESS_GRANT_MINUTES` (default 30). A MongoDB TTL index
removes expired grants.

### Access scope

The patient creator and an authoring doctor keep access after a QR grant
expires. Access checks are patient-scoped, so an authoring doctor can review the
patient's chart rather than only the individual record they wrote.
Appointment-only doctors lose access when their grant expires.

### QR card management

Only the patient's creator or an administrator may retrieve or rotate the QR
card. Any other doctor is rejected even while they hold a current clinical
access grant. Card retrieval and rotation are rate-limited to 30 requests per
minute.

## QR token security

- Tokens are opaque random values prefixed `mvh1_` (32 random bytes,
  base64url).
- Verification uses only the SHA-256 hash (`QrToken.tokenHash`). The raw token
  exists in the rendered QR image and the patient's card.
- Tokens are not guessable. Because the rendered QR image is stored, a party
  with database read access could decode the image and recover the token; this
  is an accepted limitation for the current scope.
- Rotating a token revokes all previous active tokens for that patient. A
  partial unique index enforces at most one active token per patient.
- Verification failures are audited; success grants time-boxed access.
- The QR image is a PNG data URL stored with the token record, so the server does
  not need to retain the raw token to re-display an existing card.

### Policy decisions

- Active tokens do not expire automatically; they remain valid until rotated or
  the patient is deleted.
- The rendered PNG data URL stays stored with the token record. Encrypting or
  not storing the image remains a future hardening option, not current
  behavior.
- Card retrieval and rotation are limited to the patient creator or an
  administrator and are rate-limited to 30 requests per minute.

## Record integrity

- Draft records are editable only by their author.
- Finalization computes a SHA-256 hash over canonical fields plus the previous
  finalized hash for that patient, forming a per-patient chain.
- New hashes use version 2: deterministic JSON with sorted keys at every depth.
  Legacy records remain verifiable through the original hash format.
- Finalization assigns a per-patient `chainSequence` and retries on a duplicate
  key. A partial unique index prevents two concurrent finalizations from
  creating the same chain position.
- Addenda are insert-only. Each addendum stores the finalized record hash plus
  its own `addendumHash`, `prevAddendumHash`, and `chainSequence`; a partial
  unique index serializes concurrent addenda.
- Mongoose pre-hooks block updates, deletes, replacement operations, and bulk
  writes for finalized records, addenda, reports, prescriptions, and audit
  logs. Draft record edits still go through the authoring controller.
- `GET /records/:id/verify` recomputes the patient's chain up to the requested
  record and checks addenda hashes and links.
- `npm run verify:chain` (or `npm run verify:chain -- <recordId>` from the root)
  runs the same check from a maintenance shell and exits non-zero on failure.
- Automated tests exercise concurrent finalization, direct-database tampering,
  and query-level append-only guards against a dedicated test database.
- Audit entries are append-only from the application's perspective; there is no
  edit/delete endpoint.

### Known limitation

The chain is computed and enforced in application code and the database. It
detects casual tampering through the API, but a party with direct database write
access could rewrite records and hashes. A production system should add
external anchoring, signed audit exports, or WORM storage.

## Upload security

- Multer uses memory storage and enforces `MAX_UPLOAD_MB` per file.
- The MIME type must be `application/pdf`, `image/jpeg`, or `image/png`, and the
  file must match that type's magic bytes.
- Files are written under `storage/` with UUID names; the client filename is
  stored only as metadata.
- `storage/` is gitignored and is not served statically.
- Downloads go through authenticated endpoints that verify patient access and
  audit the view.
- Report and prescription downloads also verify that the referenced
  `FileAsset` belongs to the same patient and expected owner type.
- Before serving, the file is re-read and its size and SHA-256 checksum must
  match the stored metadata. A mismatch returns an error instead of the file.
- Responses set `Content-Disposition` (inline/attachment), `Cache-Control:
  private, no-store`, `X-Content-Type-Options: nosniff`, and an explicit
  `Content-Type`.
- `resolveStoragePath` confines reads to the storage root.

## Transport and headers

- Helmet sets baseline security headers.
- CORS is restricted to `CLIENT_ORIGIN` (comma-separated allowlist) with
  credentials enabled.
- `requireTrustedOrigin` requires an allowlisted `Origin` on every unsafe
  request; missing and untrusted origins are rejected.
- JSON and URL-encoded bodies are limited to 1 MB.
- `x-powered-by` is disabled.
- Production should terminate TLS and set `NODE_ENV=production` so cookies get
  the `secure` flag and error details are hidden.

## Input validation and rate limiting

- Zod schemas validate and normalize bodies and queries before controllers run,
  including admin pagination, slot dates, and date-of-birth bounds.
- Object ids are validated before database use.
- Rate limits:
  - Login: 20 attempts per 15 minutes per client.
  - QR verification: 60 per minute.
  - QR card view/rotation: 30 per minute.
  - Uploads: 40 per minute.
- Duplicate-key errors are mapped to safe `409` responses.

## Auditing

`writeAudit` records actor, role, action, resource, patient, IP, user agent, and
metadata. Audited actions include login success/failure/logout, patient
list/view/create/update/card view/access status, QR success/failure/rotate,
record list/view/create/update/finalize/addendum/audit-view/verification,
report and prescription list/upload/download, file view, doctor dashboard and
history reads, appointment list/create, availability changes, and admin
finalized-record list/detail reads.

Audit writes are best-effort: a logging failure is printed but does not fail the
primary request, so a compromised audit store cannot take down clinical
operations. For stricter compliance, make audit writes transactional with the
operation they describe.

## Secret management

- `.env` is gitignored; `.env.example` contains placeholders only.
- `JWT_SECRET` is required and length-checked at startup.
- Seed passwords come from environment variables and are never hardcoded in
  source.
- No secrets are logged.

## Recommended production hardening

- Serve over HTTPS and set `NODE_ENV=production`.
- Move uploads to encrypted object storage with signed access.
- Add MFA, password reset, and account lockout.
- Add external audit anchoring and record export verification.
- Add monitoring, alerting, and tested backups.
- Run dependency and container scanning, and a formal security review.
