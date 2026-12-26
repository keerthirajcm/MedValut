# Implementation Status

Last verified: 2026-12-06

This document records the audit of the existing MedVault repository, the work
completed after the audit, and the evidence that was actually executed. It
distinguishes implemented behaviour from manual/runtime checks and from residual
risks.

## Audit context

- Repository: `C:\Users\keert\OneDrive\Desktop\mv` (npm workspaces monorepo).
- Runtime used for verification: Node `v26.14.0`, npm `11.21.3`.
- MongoDB: local `mongod` reachable at `127.0.0.1:27017`; the `medvault`
  database was readable and reported 17 collections.
- Git: no `git` executable and no repository metadata are available, so Git
  status/log/branch inspection was not possible. A pre-change source backup
  already exists at `backup-pre-repair/`.
- Secrets: `.env` contains the required keys. Values were inspected only for
  presence/validation and are not reproduced in this document or in any log.

## Result summary

The repository already contained substantial working QR, access, record-integrity
and WebAuthn implementation. The audit found **one partial area** (administrator
QR card retrieval/display) and **one configuration gap** (environment/WebAuthn
policy validation), both now closed. No existing feature was recreated or
replaced.

Current evidence:

- Server tests: **11 files, 97 tests passed**.
- Type check: **passed** for client and server.
- Production build: **passed** for client (`vite build`) and server (`tsc`).
- MongoDB connectivity: **passed** (read-only connect/list check).
- Identity-card HTTP check: **passed** (admin retrieval repeated for all 3
  existing patients returned the same image and `issuedAt`; no rotation).
- Client automated tests: **not available** (the client workspace has no test
  script).

## Nine audited feature areas

| # | Area | Classification after audit | Evidence |
| - | ---- | -------------------------- | -------- |
| 1 | Patient retrieves/displays own QR card | **Fully implemented** | `patientPortal.controller.getMyCard`, `PatientCardPage.tsx`; `auth-appointments.test.ts` self-retrieval case |
| 2 | Creating doctor retrieves/displays QR cards they created | **Fully implemented** | `patient.controller.getPatientCard`, `assertPatientCardAccess`, `PatientCardPanel.tsx`; `auth-appointments.test.ts`, `access-policy.test.ts` |
| 3 | Authorized admin retrieves/displays QR cards, with search/filter/sort | **Completed in this pass** (was partially implemented: list/rotate/revoke existed, retrieval/display did not) | Added `admin.controller.getPatientQr`, `GET /admin/qr/:id/card`, `adminApi.retrieveQr`, View action in `AdminQrPage.tsx`; covered by `admin-search.test.ts` |
| 4 | Only creating doctors and authorized admins may rotate | **Fully implemented** | `assertPatientCardAccess`; controller/routes restrict rotation; `access-policy.test.ts`, `auth-appointments.test.ts` |
| 5 | QR tokens never auto-expire; HMAC derivation; hash-only storage; raw tokens never logged; images generated on demand | **Fully implemented** | `qr.service.ts` (`mvh2_`, HMAC-SHA256, `qrTokenVersion`), `QrToken.ts` (no expiry field), on-demand PNG rendering; `qr-policy.test.ts` |
| 6 | Temporary doctor access grants expire after 30 minutes | **Fully implemented / hardened** | `AccessGrant` TTL index, `grantPatientAccess`, `env.accessGrantMinutes` now validated to 1-30; `access-policy.test.ts`, `validation.test.ts` |
| 7 | Finalized records immutable; corrections as separate addenda | **Fully implemented** | Append-only hooks, hash chain, addendum chain; `db-integrity.test.ts`, `record-integrity.test.ts`, `clinical-flow.test.ts` |
| 8 | Doctor/admin biometric login through secure WebAuthn/passkeys, not custom facial recognition | **Completed and hardened in this pass** (now a mandatory second factor after password verification) | `webauthn.service.ts`, `webauthn.controller.ts`, `preAuth.service.ts`, `AuthTransaction`/passkey models/routes, `LoginPage.tsx`, `PasskeyManager.tsx`; `webauthn.test.ts`. Only public keys/credential metadata are stored; challenges are single-use, expiring, and bound to the pre-auth transaction |
| 9 | Security audit logging for QR, authentication, WebAuthn and admin actions | **Fully implemented** | `utils/audit.ts`, append-only `AuditLog`, QR view/rotate/revoke and WebAuthn events; `clinical-flow.test.ts`, `admin-search.test.ts` (new `qr.view` assertion), `webauthn.test.ts` |

No area was classified "not implemented" or "implemented but failing tests" after
the final run.

## Identity-card "That entry already exists" incident (2026-12-04)

### Symptom

The patient portal identity-card page failed and showed **"That entry already
exists."** No card or QR image was displayed.

### Root cause

The live `qrtokens` collection still had the legacy unique partial index:

```js
{ patientId: 1, status: 1 } // unique, partialFilterExpression: { status: "active" }
```

Every existing patient already had one **active legacy `mvh1_` random token**.
The newer retrieval path derived an `mvh2_` token and attempted to insert it as a
second active row. MongoDB correctly rejected the insert with `E11000` because of
the one-active-token index. The server's generic duplicate-key branch mapped that
to the HTTP `409` message "That entry already exists.", which the client displayed
verbatim.

The index itself was not the defect: it correctly expressed "at most one active
card per patient". The defects were:

1. No migration existed for legacy active rows that cannot be re-derived because
   only their hash was stored.
2. Retrieval attempted an insert even when another active row already existed.
3. Rotation was not protected against concurrent version bumps and revocation.
4. The model declared a non-unique `{ patientId, status }` index while production
   had a unique partial one, so fresh databases lacked the concurrency guard.
5. The generic duplicate-key handler exposed a database-flavoured message to the
   patient.

### Fix

- `server/src/services/qr.service.ts`
  - Retrieval now reads the active row first and reuses it only when its hash
    matches the token derived from the patient's current version. It never
    inserts a second active row.
  - Legacy/out-of-date active rows return an actionable `409` instead of a raw
    duplicate-key failure.
  - `reconcileDerivedToken` handles lost insert races: it reuses the same token,
    adopts a newer concurrent rotation, revokes only older versions, and retries.
  - Rotation revokes only rows **below** the new version, so a concurrent newer
    rotation cannot be accidentally revoked by a stale request.
- `server/src/models/QrToken.ts`
  - Declares the intended unique partial index on active rows, matching the
    production invariant and protecting fresh databases.
- `server/src/services/qrRepair.service.ts` and
  `server/src/scripts/repair-qr.ts`
  - Idempotent controlled migration: for each patient it preserves (revokes, never
    deletes) legacy, duplicate, or stale active rows, advances `qrTokenVersion`,
    and issues exactly one current `mvh2_` row. It then aligns indexes with the
    model. Run with `npm run repair:qr`.
- `server/src/middleware/errorHandler.ts`
  - Duplicate-key responses are now user-safe, and server logs record only
    collection/key-pattern metadata, never the conflicting value.
- `client/src/pages/patient/PatientCardPage.tsx`
  - Distinguishes expired session, permission denial, and temporary server
    failure, and offers a **Try again** action without a full page reload.
- Tests in `server/tests/qr-policy.test.ts`
  - Legacy repair is one-time and preserves revoked history.
  - Concurrent retrieval produces one active row and one identical image.
  - Concurrent rotations leave exactly one active row at the current patient
    version, and the derived token verifies.

### Live data repair executed

`npm run repair:qr` was run against the local `medvault` database:

```
scannedPatients: 3, repairedPatients: 3, unchangedPatients: 0,
revokedRows: 3, issuedRows: 3, errors: 0, indexSync: 'ok'
```

Legacy rows were retained with `status: "revoked"` and a `revokedAt` timestamp.
Each patient now has exactly one active `hmac-sha256` row at their current
`qrTokenVersion`, and the live index is the unique partial active-row index.
No patient, medical record, report, or unrelated data was deleted.

### Browser-path verification

Using the running dev server and the seeded administrator account (credentials
read from `.env`, never printed), the admin card-retrieval endpoint was called
twice for each of the three existing patients:

```
Card MV-2026-000001: imageLength=5082 sameOnRepeat=True rotated=False
Card MV-2026-000002: imageLength=5174 sameOnRepeat=True rotated=False
Card MV-2026-000003: imageLength=5110 sameOnRepeat=True rotated=False
QR list count: 5; exposesTokenHash=False
Recent qr.view audit entries: 6
```

The exact patient-portal endpoint used by `PatientCardPage.tsx`
(`GET /api/patient/me/card`) was also exercised twice for a real patient
account, using a short-lived local session (the token was never printed):

```
{"status":200,"patientCode":"MV-2026-000002","imageLength":5174,
 "sameOnRefresh":true,"rotated":false}
```

Its image length matches the administrator's view of the same patient, confirming
that both callers reuse the same active card. The HTTP suite additionally covers
patient refresh, logout/login persistence, patient rotation denial, creator/admin
rotation, and post-rotation verification.

## Mandatory staff passkey second factor (2026-12-06)

### Previous behaviour

`POST /api/auth/login` issued a full session JWT for every role as soon as the
password matched. Passkey sign-in existed as an **alternative** passwordless
route, and a staff account with no passkey could continue using a password-only
session indefinitely. That did not satisfy a mandatory second factor.

### Implemented flow

1. **Password stage.** For `doctor` and `admin`, a correct password now creates a
   short-lived `AuthTransaction` instead of a session. The transaction is bound to
   the user id, role, `tokenVersion`, purpose (`authentication` or `enrollment`),
   and an expiry (`PREAUTH_TTL_SECONDS`, default 300, allowed 60–900 seconds).
   The response is `{ stage: "passkey_required", enrollmentRequired,
   preAuthExpiresAt }`; no session cookie is set.
2. **Restricted pre-auth state.** The raw transaction token is stored in a
   separate httpOnly `medvault_preauth` cookie scoped to `/api`. Only its SHA-256
   hash is persisted. `authenticate` never reads this cookie, so it cannot
   authorize a protected API. A new password login retires earlier live
   transactions for the account.
3. **Bound challenge.** `POST /api/webauthn/passkey/options` derives the account
   and role from the pre-auth transaction, not from the request body. The
   WebAuthn challenge row stores the transaction id (`preAuthId`).
4. **Atomic verification.** `POST /api/webauthn/passkey/verify` consumes the
   transaction atomically before verifying the assertion. Failed, cancelled, or
   replayed attempts cannot reuse it. The server verifies the challenge, origin,
   RP ID, credential ownership, signature, required user verification, and
   signature counter before issuing the session JWT.
5. **No passthrough for accounts without a passkey.** Such accounts receive
   `enrollmentRequired: true` and an `enrollment`-purpose transaction. Only that
   transaction may start or finish login-time enrolment. Successful enrolment
   still does not issue a session; it creates a fresh authentication transaction,
   and the user must verify with the new passkey before the dashboard opens.
6. **Signed-in enrolment and revocation.** Existing authenticated staff can add
   credentials through `/api/webauthn/register/options` and `/register/verify`,
   bound to their own account. Revocation is account-scoped. The API refuses to
   revoke the last active passkey.
7. **Recovery is not password-only.** Lost-passkey recovery is an operator task:
   verify identity out of band, then run
   `npm run recover:passkeys -- --email <staff> --reason <note> --confirm`. The
   script revokes (never deletes) all credentials, invalidates sessions,
   pre-auth transactions, and challenges, and audits the reset. The user must
   then sign in with the password, enrol a new passkey, and verify with it.
8. **Retired passwordless-only endpoints.** `/api/webauthn/login/options` and
   `/api/webauthn/login/verify` were removed; they returned `404` in tests. They
   allowed a passkey to establish a session without a preceding password
   transaction, which is the opposite of the required order.
9. **Client.** `LoginPage.tsx` now has a password stage and a passkey stage. After
   the password it shows “Password verified. Complete your biometric/passkey
   verification to continue.”, a passkey button, an explicit cancel/start-over
   action, and distinct cancelled/invalid/unsupported messages. It never
   redirects after the password alone. `useSession` only caches a session from a
   full login response.
10. **Rate limits and audit.** Password and passkey stages have independent
    rate limits. Audit events cover password verification, passkey start, passkey
    success/failure, login-time enrolment start/success/failure, revocation, and
    operator recovery.

Patient sign-in is unchanged: it still verifies the password, checks the active
patient profile, and issues a session in one stage.

### Automated scenarios added

`server/tests/webauthn.test.ts` (with software authenticators in
`server/tests/helpers/webauthn.ts`) now covers:

- password-only staff login does not create a session and protected APIs return
  `401`;
- a valid passkey completes the session, including the admin role;
- an invalid signature is rejected without a session;
- a cancelled prompt leaves no session and the cancel endpoint kills the
  pre-auth state;
- an expired pre-auth transaction is rejected;
- pre-auth token reuse after a failed ceremony is rejected;
- a challenge replayed across login transactions is rejected;
- a credential from another account/role is not offered or accepted;
- login-time enrolment works for an account with zero passkeys, still requires
  the new passkey, and only then issues a session;
- logout requires a full password plus passkey login again;
- the retired passwordless-only endpoints return `404`.

Existing suites were updated to use a helper that performs the complete
two-stage login, so their application-level assertions are unchanged.

## Work completed in this pass

1. **Administrator QR retrieval/display**
   - Added `getPatientQr` to `server/src/controllers/admin.controller.ts`. It uses
     `assertPatientCardAccess` (admin path), calls `issueQrToken(..., { rotate:
     false })`, returns the current card with `rotated: false`, sets no-store
     response headers, and writes a `qr.view` audit entry.
   - Added `GET /admin/qr/:id/card` with the existing QR card rate limiter before
     the rotate/revoke routes.
   - Added `adminApi.retrieveQr` and a per-row **View** action in
     `client/src/pages/admin/AdminQrPage.tsx`. The preview card now distinguishes
     a non-rotating view from a rotation.
2. **Appointment filter hardening**
   - `GET /admin/appointments` now rejects a reversed `dateFrom`/`dateTo` range with
     `400` in addition to the existing client-side constraint.
3. **Environment and WebAuthn configuration validation**
   - `server/src/config/env.ts` now rejects malformed RP IDs (scheme/port/path/
     wildcard), invalid or path-bearing expected origins, non-HTTPS production
     origins, origins not covered by the RP ID, identical JWT/QR secrets, and
     access-grant lifetimes above 30 minutes.
4. **WebAuthn revocation metadata**
   - Revoking a passkey now records `revokedBy` on the credential.
5. **Tests added**
   - `admin-search.test.ts`: admin card retrieval is idempotent, audited, and
     restricted to admins; unknown patients return `404`.
   - `validation.test.ts`: 30-minute grant cap, RP ID/origin relationship, and
     distinct QR/session secrets.
   - `qr-policy.test.ts`: legacy-row repair, concurrent retrieval, concurrent
     rotation, and current-version verification.
6. **Documentation corrected**
   - Replaced stale opaque-`mvh1_` descriptions with the implemented HMAC-derived
     `mvh2_` lifecycle in `README.md`, `docs/security.md`, `docs/data-model.md`,
     `docs/api.md`, `docs/architecture.md`, and `docs/README.md`.
   - Added WebAuthn/passkey flow and endpoint documentation.

## Implemented policies (verified against source)

- Patient can retrieve/display only their own card (`getMyCard`); cross-patient
  identifiers are rejected.
- Creating doctor can retrieve/display cards for patients they created; another
  doctor with even a live clinical grant cannot manage the card.
- Administrators can retrieve/display any card and rotate/revoke.
- Rotation/revocation is denied to non-creator doctors.
- Tokens are deterministic `mvh2_` HMAC values scoped by patient id and
  `qrTokenVersion`; only SHA-256 hashes and short prefixes are persisted.
- No `expiresAt` exists on `QrToken`; validity is status plus the current patient
  version. Rotation/revocation permanently invalidate old printed cards.
- Temporary doctor grants expire after the configured `ACCESS_GRANT_MINUTES`
  (default 30, hard maximum 30).
- QR images are rendered per response and never stored.
- Raw tokens are not written to MongoDB, disk, logs, list endpoints, or audit
  metadata (audit stores only prefix/version metadata).
- Finalized records are append-only; corrections use separately chained addenda.
- Passkeys are a **mandatory second factor** for doctors/admins after password
  verification. Passwords create only a short-lived pre-auth transaction; a
  session is issued only after a valid WebAuthn ceremony bound to that
  transaction. Public-key-only storage, expiring single-use challenges, required
  user verification, and a signature counter check are enforced. There is no
  custom facial recognition.
- Staff accounts without a passkey are forced through login-time enrolment and
  still cannot obtain a session until the newly enrolled passkey verifies. The
  last active passkey cannot be revoked through the API; recovery is an
  operator-verified maintenance action.
- QR and WebAuthn actions are audited; audit logs are append-only from the
  application's perspective.

## Verification evidence (executed)

### Server tests

Command (repository root):

```powershell
npm test --workspace @medvault/server
```

Final result:

```
Test Files  11 passed (11)
     Tests  97 passed (97)
  Duration  21.77s
```

Coverage by file:

| File | Coverage |
| ---- | -------- |
| `access-policy.test.ts` | Creator/authorship/grant access, expiry, appointment-only denial, QR card management restriction |
| `admin-search.test.ts` | Admin QR/name/code search, status/date filters, sorting, invalid queries, admin card retrieval/audit, appointment filters |
| `auth-appointments.test.ts` | Patient registration, role isolation, logout invalidation, patient self-service, appointments, QR retrieval/rotation over HTTP |
| `clinical-flow.test.ts` | Record lifecycle/immutability, report upload/private streaming, admin oversight endpoints |
| `db-integrity.test.ts` | Concurrent finalization, addendum integrity, append-only guards |
| `http-hardening.test.ts` | Trusted-origin enforcement and public health response |
| `patient-lookup.test.ts` | Patient-ID validation, lookup authorization/audit |
| `qr-policy.test.ts` | Idempotent retrieval, rotation/revocation, hash-only storage, no listing exposure, no expiry, token verification, legacy repair, concurrent retrieval/rotation |
| `record-integrity.test.ts` | Stable stringify, hash v2, addendum chaining |
| `validation.test.ts` | Input validation plus security configuration policy |
| `webauthn.test.ts` | Mandatory password + passkey staff login, pre-auth binding, valid/invalid/cancelled/expired/replayed ceremonies, wrong-role credential rejection, login-time enrolment, logout/re-login, credential listing/revocation |

Tests use dedicated `medvault-test*` databases and skip themselves when MongoDB
is unreachable. They never touch the real `medvault` database.

**Transient note:** earlier in the audit, one test invocation failed with
MongoDB `server monitor timeout` / 30-second test timeouts. An immediate rerun of
the same code passed. The final run after the mandatory-second-factor change
passed 97/97. This is a local database/monitor timing issue, not a change in test
outcome; CI should still use a stable MongoDB instance and may need a higher
timeout and retry policy.

### Type check

```powershell
npm run typecheck
```

Passed for `@medvault/client` (`tsc -b`) and `@medvault/server`
(`tsc -p tsconfig.json --noEmit`).

### Production build

```powershell
npm run build
```

Passed. `vite build` emitted the client bundle and `tsc` emitted the server
`dist/`. Post-build inspection confirmed WebAuthn controller/service/routes/models
are present in `server/dist`.

### MongoDB connectivity

Read-only script connected to `mongodb://127.0.0.1:27017/medvault`:

```
MongoDB connected: medvault
Collections: 17
```

No collection or document was modified by this check.

### Frontend tests

There is no client test script in `client/package.json`; frontend verification is
limited to TypeScript and the production build. Client flows are exercised
indirectly through the server HTTP suites.

## Required configuration

| Variable | Requirement |
| -------- | ----------- |
| `MONGODB_URI` | MongoDB connection string |
| `CLIENT_ORIGIN` | Allowed frontend origin(s), comma-separated |
| `JWT_SECRET` | At least 32 characters; required at boot |
| `QR_TOKEN_SECRET` | At least 32 characters, different from `JWT_SECRET`; used to derive `mvh2_` tokens |
| `WEBAUTHN_RP_ID` | Bare host name only (`localhost` or a registrable domain), no scheme/port/path |
| `WEBAUTHN_RP_NAME` | Display name for passkey prompts |
| `WEBAUTHN_EXPECTED_ORIGIN` | Origin(s) only; must use HTTPS in production and be covered by the RP ID |
| `WEBAUTHN_CHALLENGE_TTL_SECONDS` | Optional, default `300`, allowed `30`-`900` |
| `PREAUTH_TTL_SECONDS` | Optional, default `300`, allowed `60`-`900`; lifetime of the password-verified staff pre-auth state |
| `ACCESS_GRANT_MINUTES` | Optional, default `30`, allowed `1`-`30` |
| `MAX_UPLOAD_MB` | Optional, allowed `1`-`50` |
| `PORT` | Optional API port |

The local `.env` contains all required keys and `ACCESS_GRANT_MINUTES=30`;
`WEBAUTHN_CHALLENGE_TTL_SECONDS` is absent and therefore uses the safe default.
Secret values, lengths beyond the validation statement, and hash material were
never printed in reports.

## Residual risks and limitations

1. **Local MongoDB stability** - the first full test run hit monitor timeouts
   under load. This is environmental, but CI should use a stable database and
   explicit retries/timeouts.
2. **Legacy `mvh1_` rows** - the controlled migration (`npm run repair:qr`)
   revokes (never deletes) legacy active rows and issues one derived row. After
   migration no legacy active row remains. In an un-migrated installation,
   verification still accepts a legacy active token, but the identity-card page
   returns an actionable "must be reissued" message until the migration runs.
3. **Secret rotation** - changing `QR_TOKEN_SECRET` invalidates all derived
   tokens; affected patient cards must be re-issued. This is intentional and
   documented.
4. **Audit durability** - audit writes are best-effort and do not participate in
   the clinical transaction.
5. **Record-chain trust boundary** - the hash chain detects API-level and casual
   database tampering, not a party who can rewrite records and hashes together.
   No external anchoring/WORM exists.
6. **Standalone transactions** - finalization uses transactions when supported and
   otherwise a conditional update plus a partial unique index; multi-document
   atomicity is not full on standalone MongoDB.
7. **No frontend test suite** - client behaviour relies on type checking, build,
   and server-side HTTP tests.
8. **Deployment** - no container/TLS termination/monitoring/backup automation;
   production WebAuthn requires HTTPS and a correct RP ID.
9. **Git history** - unavailable in this environment, so no commit/diff evidence
   can be produced.
10. **Authenticator availability** - staff sign-in requires a WebAuthn-capable
    browser/device or security key. Some devices offer fingerprint, face, or PIN
    unlock; not every device supports every method. There is no password-only
    fallback by design.
11. **Recovery depends on operator process** - the recovery script removes the
    second factor only after a human operator verifies identity out of band. If
    operator access or that verification process is weak, recovery becomes a
    social-engineering path. The script itself revokes credentials, invalidates
    sessions, and audits the action.

## How to resume

From `C:\Users\keert\OneDrive\Desktop\mv`:

```powershell
npm install
npm run seed
npm run repair:qr      # one-time legacy QR migration (idempotent)
npm run dev:server     # terminal 1
npm run dev:client     # terminal 2
```

Open `http://localhost:5173`.

Staff sign in with the seeded password, then enrol a passkey on first use and
verify with it. If a staff member loses every passkey, verify their identity out
of band and run:

```powershell
npm run recover:passkeys -- --email doctor@medvault.local `
  --reason "Verified identity in person with employee ID" --confirm
```

Re-run verification:

```powershell
npm test --workspace @medvault/server
npm run typecheck
npm run build
```

## Notes on data safety

- No real users or clinical data were deleted.
- The QR migration revoked legacy rows in place and issued derived replacements;
  it did not delete token history.
- Automated tests used isolated `medvault-test*` databases.
- The MongoDB connectivity and HTTP card checks did not modify patients, records,
  or clinical data; repeated card retrieval did not rotate tokens.
- The pre-repair source backup remains at `backup-pre-repair/` and was not
  modified.
