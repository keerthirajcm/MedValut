# Security Model

MedVault handles clinical data, so the design favors short-lived QR access
grants, private-by-default storage, and tamper-evident records. This document
describes the implemented controls and their limits.

## Threat model (summary)

Primary concerns:

- Unauthorized access to patient identity and clinical data.
- Replay or forgery of patient QR codes.
- Silent modification of finalized clinical records.
- Path traversal or content-type abuse through uploads.
- Session theft or privilege escalation between roles.
- Exposure of secrets or uploaded files.

Out of scope for the current implementation: regulatory certification, formal
penetration testing, and production hardening (TLS termination, WAF, backups,
monitoring). Patient self-service authentication **is** implemented and covered
below.

## Authentication

- Passwords are hashed with bcrypt at 12 rounds (`utils/crypto.ts`).
- Login compares the submitted role against the stored role and requires
  `status: "active"`. Failures are audited without revealing which factor was
  wrong.
- Public patient self-registration creates a `User` with `role: "patient"` on the
  server. Callers cannot request `doctor` or `admin`; there is no public doctor
  or admin registration route.
- Self-registration does **not** create a session. The client redirects to the
  login page with a success message.
- Sessions are JWTs signed with `JWT_SECRET` (minimum 32 characters, required at
  boot) and delivered as an httpOnly cookie:
  - `httpOnly: true`
  - `sameSite: "strict"`
  - `secure` in production
  - 12-hour expiry
- Every authenticated request reloads the user and verifies `status`, `role`,
  and `tokenVersion`. Bumping `tokenVersion` invalidates all existing sessions.
- Logout increments `tokenVersion` before clearing the cookie, so a copied
  token cannot be reused. Password changes do the same.
- Unknown accounts are compared against a dummy bcrypt hash to reduce login
  timing differences. Passwords are limited to bcrypt's 72-byte boundary.
- JWTs pin the `HS256` algorithm and are checked with an issuer and audience.

### Mandatory two-stage staff sign-in

Doctor and admin accounts cannot obtain a session from a password alone. Patient
sign-in is unchanged and still issues a session after password verification.

1. `POST /api/auth/login` verifies email, password, role, and account status. For
   staff it creates a short-lived `AuthTransaction` (default 300 seconds,
   configurable with `PREAUTH_TTL_SECONDS`, allowed 60–900 seconds) and returns
   `stage: "passkey_required"`. No session JWT is issued.
2. The transaction is delivered as a separate httpOnly
   `medvault_preauth` cookie (`__Secure-` prefix in production), scoped to
   `/api`, `sameSite: "strict"`, and `secure` in production. Only a SHA-256 hash
   of its random token is stored, so a database reader cannot replay the cookie.
3. The transaction is bound to one user, role, `tokenVersion`, purpose
   (`authentication` or `enrollment`), and expiry. Starting a new password login
   for the account retires any other live transaction. The pre-auth cookie is
   never accepted by `authenticate`; protected APIs require the session cookie.
4. `POST /api/webauthn/passkey/options` derives the user and role from the
   pre-auth transaction, never from the request body. The WebAuthn challenge is
   stored with the transaction id, so it cannot be completed by a different
   login or account.
5. `POST /api/webauthn/passkey/verify` atomically consumes the transaction
   **before** verifying the assertion. A failed, cancelled, or replayed attempt
   therefore cannot reuse the same pre-auth state. The server verifies the
   challenge, expected origin, RP ID, credential ownership, signature, required
   user verification, and signature counter.
6. Only after that verification is the session JWT cookie issued. The WebAuthn
   challenge is deleted atomically (`findOneAndDelete`) as part of verification.

Both stages are rate-limited independently. Password verification, passkey
options/verification, and login-time enrolment write audit events for success
and failure.

### Passkey enrolment and migration

- An existing or newly seeded staff account with **zero active passkeys** is not
  silently admitted. The password stage marks the login as
  `enrollmentRequired: true` and creates an `enrollment`-purpose transaction.
- `POST /api/webauthn/enroll/options` and `/enroll/verify` only accept that
  transaction. They cannot be pointed at another account, and successful
  enrolment does **not** create a session. It creates a fresh
  `authentication`-purpose transaction so the user must immediately prove the
  new credential works before the dashboard opens.
- Staff who are already signed in can add more passkeys from
  `POST /api/webauthn/register/options` and `/register/verify`. Registration and
  revocation require an authenticated doctor or admin account, and credentials
  are always keyed by that account's user id. A credential belonging to another
  user or role is never considered during verification.
- The API refuses to revoke the last active passkey, because that would lock the
  account out. Removing the final passkey requires the recovery procedure below.

### Lost-passkey recovery

There is intentionally no password-only self-service recovery that resets or
bypasses the second factor. If a staff member loses every passkey:

1. The operator verifies the person's identity **out of band** (in person, on a
   known video call, or through the organisation's service desk). A password,
   email, or phone call alone is not sufficient.
2. The operator runs the maintenance script:

   ```powershell
   npm run recover:passkeys -- --email doctor@medvault.local `
     --reason "Verified identity in person with employee ID" --confirm
   ```

3. The script revokes (never deletes) every active credential, invalidates live
   sessions and half-finished login transactions, removes outstanding WebAuthn
   challenges, and writes an `auth.webauthn.recovery.reset` audit entry.
4. The user signs in with their password, enrols a new passkey, and must verify
   with that passkey before a session is issued.

The script does not change passwords and does not create a session.

### WebAuthn / passkeys

Doctor and admin sign-in requires standard platform or roaming-authenticator
WebAuthn as a second factor after the password. This is not a custom facial
recognition system; MedVault never sees or stores biometric data.

- The server stores only the credential public key, credential id, transports,
  signature counter, device type, and backup state. Private keys remain on the
  authenticator.
- Registration and authentication use `@simplewebauthn/server` with the configured
  `WEBAUTHN_RP_ID` and `WEBAUTHN_EXPECTED_ORIGIN` values. `userVerification` is
  required for both ceremonies.
- Challenges are random, expire after `WEBAUTHN_CHALLENGE_TTL_SECONDS` (default
  300, capped at 900), are single-use, and a new ceremony invalidates the previous
  one for that user, ceremony type, and pre-auth transaction. Authentication
  challenges are consumed with an atomic `findOneAndDelete`, preventing replay.
- Only `doctor` and `admin` accounts may enrol or use passkeys. Authentication
  ceremonies are bound to the pre-auth transaction; enrolment is bound to the
  authenticated account or the login-time enrolment transaction.
- The signature counter is checked; a backwards counter is treated as a possible
  cloned authenticator.
- Passkey enrolment start/success/failure, password verification, sign-in
  start/success/failure, credential revocation, and operator recovery are written
  to the audit log. Patient accounts do not use passkeys.
- Some devices offer fingerprint, face, or PIN unlock; not every device supports
  every method. The browser and authenticator decide which method is available.

### Known limitation

There is no per-device session list yet: logout revokes every active session
for the account, not just the device that logged out.

## Authorization

Three roles:

| Role | Capabilities |
| ---- | ------------ |
| `doctor` | Full workspace for accessible patients: registry, QR scanning, records, reports, prescriptions, availability, appointments, and own profile |
| `patient` | Own profile, own finalized records, own reports and prescriptions, own identity card, and appointment booking/cancellation |
| `admin` | Read-only oversight: directories, **finalized** records, reports, QR management, appointment monitoring, audit logs, and safe settings |

Route groups apply `authenticate` then `requireRole`. Controllers add
object-level checks (for example, only the authoring doctor may edit or finalize
a draft, and a patient may only read their own data). The client role is only a
UI hint; the server never trusts a role supplied by the browser.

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

### Hybrid authored-resource rule

- Permanently accessible to the **authoring doctor**: the records, reports, and
  prescriptions they created.
- Accessible to **any other doctor** only while they hold a live QR access grant
  for that patient.
- A QR grant is therefore required for another doctor to read records, reports,
  or prescriptions, even though a `patient_created` relationship of the
  requesting doctor would otherwise grant chart access. The specific
  `assertRecordAccess` / `assertAuthoredResourceAccess` checks enforce
  author-or-live-grant semantics for clinical documents.
- A patient can always read their own finalized records, reports, and
  prescriptions; drafts are not exposed to patients.
- Administrators can read finalized records and report/prescription files
  read-only.

### QR card management

- **Retrieval** is available to the patient (own card), the creating doctor, and
  administrators. It re-derives the current token without rotating: `qrTokenVersion`
  is unchanged and active rows are not revoked. Patients and creating doctors can
  display/download the card; administrators can view any card.
- **Rotation** is limited to the patient's creator or an administrator. It bumps
  `qrTokenVersion`, revokes every active token, and issues one new derived token,
  permanently invalidating old printed cards.
- **Revocation** is limited to administrators (via `/admin/qr/:id/revoke`) and also
  bumps the version and revokes all active tokens.
- Card retrieval and rotation are rate-limited. Admin card retrieval is available
  at `GET /admin/qr/:id/card` and is audited as `qr.view`.

## QR token security

- Tokens are deterministic `mvh2_` values derived with
  `HMAC-SHA256(QR_TOKEN_SECRET, "medvault:qr:v1:<patientId>:<tokenVersion>")`.
  `QR_TOKEN_SECRET` is required, must be at least 32 characters, and must differ
  from `JWT_SECRET`.
- Only the SHA-256 hash (`QrToken.tokenHash`) and a short display prefix
  (`tokenPrefix`) are stored. The raw token is derived in memory and exists only
  in the rendered QR image returned to an authorized caller.
- QR images are generated **on demand** for the current response. No PNG data
  URL is stored in MongoDB or on disk, so a database reader cannot recover a raw
  token from a stored image.
- Tokens have **no automatic expiry**. Validity is governed solely by `status`
  (`active` / `revoked`) plus the patient's current `qrTokenVersion`. A token
  remains valid until an explicit rotation or revocation.
- Verification failures are audited; success grants time-boxed access.
- List endpoints omit `tokenHash`, so administrators can audit token status
  without being able to replay a token.
- At most one row per patient may be `active` (unique partial index). Retrieval
  never inserts a second active row and never rotates; concurrent requests
  reconcile to the same card or the newest rotation.
- Legacy `mvh1_` random tokens are still accepted by verification in an
  un-migrated installation. Run `npm run repair:qr` to revoke (not delete) each
  legacy active row and issue one derived replacement; the identity-card page
  then becomes available again.

### Policy decisions

- Active tokens do not expire automatically; they remain valid until rotated or
  revoked.
- Retrieval is non-rotating and does not create a new active row. Rotation is the
  only operation that revokes the prior card and advances the version; revocation
  also advances the version so the revoked card cannot be derived again.
- Temporary access grants (not tokens) expire after `ACCESS_GRANT_MINUTES`; the
  configured value is capped at 30 minutes by environment validation.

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

### Transaction behavior

`finalizeRecordAtomically` uses a MongoDB transaction when the deployment
supports them (replica set or sharded cluster). On a standalone `mongod`,
transactions are unavailable, so the implementation falls back to a conditional
update plus a partial unique index and bounded retries. This serializes
concurrent finalizations but does not provide full multi-document atomicity on
standalone MongoDB.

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
- DICOM is not supported; no DICOM handling existed to preserve.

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
  including admin pagination, slot dates, registration, password change, and
  date-of-birth bounds.
- Object ids are validated before database use.
- Rate limits:
  - Login and patient registration: 20 attempts per 15 minutes per client.
  - Passkey sign-in stage (options and verification) and login-time enrolment:
    30 attempts per 15 minutes per client.
  - QR verification: 60 per minute.
  - QR card view/rotation: 30 per minute.
  - Uploads: 40 per minute.
- Duplicate-key errors are mapped to safe `409` responses.

## Auditing

`writeAudit` records actor, role, action, resource, patient, IP, user agent, and
metadata. Audited actions include login success/failure/logout, password-verified
staff login, passkey challenge start/success/failure, login-time enrolment,
credential revocation, operator passkey recovery, patient
list/view/create/update/card view/access status, QR success/failure/rotate/revoke,
record list/view/create/update/finalize/addendum/audit-view/verification,
report and prescription list/upload/download, file view, doctor dashboard,
profile, and history reads, patient portal reads, appointment list/create/cancel,
availability changes, and admin overview/directory/finalized-record/report/QR/
appointment/audit/settings reads.

Audit writes are best-effort: a logging failure is printed but does not fail the
primary request, so a compromised audit store cannot take down clinical
operations. For stricter compliance, make audit writes transactional with the
operation they describe.

## Secret management

- `.env` is gitignored; `.env.example` contains placeholders only.
- `JWT_SECRET` is required and length-checked at startup.
- Seed passwords come from environment variables and are never hardcoded in
  source.
- No secrets, database URIs, or storage paths are returned by the admin settings
  endpoint.
- No raw QR tokens are stored, logged, or returned by list endpoints.

## Recommended production hardening

- Serve over HTTPS and set `NODE_ENV=production`.
- Move uploads to encrypted object storage with signed access.
- Add a patient password-reset flow and per-device session management.
- Add external audit anchoring and record export verification.
- Add monitoring, alerting, and tested backups.
- Run dependency and container scanning, and a formal security review.
