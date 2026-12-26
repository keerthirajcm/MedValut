# Data Model

All models are Mongoose schemas in `server/src/models`. Shared options come from
`common.ts`: timestamps are enabled, `versionKey` is disabled, and JSON output
maps `_id` to `id` and removes `_id`.

```
User 1──1 Doctor
Doctor 1──* Patient            (createdBy on Patient)
Doctor 1──* MedicalRecord      (doctorId)
Patient 1──* MedicalRecord
MedicalRecord 1──* MedicalRecordAddendum
Patient 1──* Report ──1 FileAsset
Patient 1──* Prescription ──0..1 FileAsset
Patient 1──* QrToken
Doctor 1──* AccessGrant ──1 Patient
Doctor 1──* AvailabilityRule / AvailabilityException / Appointment
*  ──*  AuditLog (resourceType + resourceId/patientId)
```

## User

`server/src/models/User.ts`

| Field | Notes |
| ----- | ----- |
| `email` | Unique, lowercased, trimmed |
| `passwordHash` | bcrypt hash, `select: false` |
| `name` | Display name |
| `role` | `doctor` or `admin` |
| `status` | `active` or `disabled` |
| `tokenVersion` | Bumped to invalidate existing sessions |
| `lastLoginAt` | Updated on successful login |

## Doctor

`server/src/models/Doctor.ts`

| Field | Notes |
| ----- | ----- |
| `userId` | Unique reference to `User` |
| `fullName`, `specialization`, `licenseNumber` | Required; license unique |
| `phone`, `bio` | Optional |

## Patient

`server/src/models/Patient.ts`

| Field | Notes |
| ----- | ----- |
| `patientCode` | Unique, generated as `MV-<year>-<sequence>` |
| `fullName`, `dateOfBirth`, `sex`, `bloodGroup` | Required demographics |
| `phone`, `email`, `address` | Optional contact data |
| `emergencyContactName`, `emergencyContactPhone` | Optional |
| `allergies` | Array of strings |
| `photoFileId` | Optional reference to `FileAsset` |
| `status` | `active` or `inactive` |
| `createdBy` | `User` id of the registering doctor |

`Counter` (`server/src/models/Counter.ts`) provides atomic per-key sequences
for patient codes.

## QrToken

`server/src/models/QrToken.ts`

| Field | Notes |
| ----- | ----- |
| `patientId` | Owning patient |
| `tokenHash` | SHA-256 of the opaque token; unique |
| `tokenPrefix` | Short display prefix |
| `qrImage` | PNG data URL rendered at issue time |
| `status` | `active` or `revoked` |
| `issuedAt`, `revokedAt`, `revokedBy` | Lifecycle metadata |

A partial unique index allows **one active token per patient**. Issuing a new
token revokes all earlier active tokens for that patient.

## AccessGrant

`server/src/models/AccessGrant.ts`

| Field | Notes |
| ----- | ----- |
| `doctorId`, `patientId` | Grant subject and object |
| `source` | `qr_scan`, `patient_created`, or `treatment` |
| `expiresAt` | TTL index removes the document automatically |
| `revokedAt` | Optional early revocation |

Access is also implied by `createdBy` or by a medical record authored by the
doctor. An appointment alone does not imply access; see
`services/access.service.ts`.

## MedicalRecord

`server/src/models/MedicalRecord.ts`

| Field | Notes |
| ----- | ----- |
| `patientId`, `doctorId` | References, both indexed |
| `status` | `draft` or `finalized` |
| `encounterDate` | Date of the encounter |
| `chiefComplaint`, `diagnosis`, `notes` | Clinical text |
| `vitals` | Structured blood pressure, heart rate, temperature, weight, height, SpO₂ |
| `recordHash`, `prevHash` | Hash chain fields |
| `chainSequence` | Per-patient finalized position; unique with `patientId` |
| `hashVersion` | `1` legacy hash format, `2` deterministic canonical JSON |
| `finalizedAt`, `finalizedBy` | Finalization metadata |

Indexes:

- `{ patientId, status, createdAt }`
- `{ doctorId, status, finalizedAt }`
- `{ patientId, chainSequence }` (unique when `chainSequence` exists)

Invariants:

- A finalized record cannot be saved again, updated, replaced, or deleted.
  Pre-hooks block `save`, `findOneAndUpdate`, `updateOne`, `updateMany`,
  `findOneAndDelete`, `deleteOne`, `deleteMany`, `findOneAndReplace`,
  `replaceOne`, and `bulkWrite`.
- Finalization writes the status change atomically, assigns the next
  `chainSequence`, and retries on a duplicate key so two concurrent
  finalizations cannot fork the chain.

## MedicalRecordAddendum

`server/src/models/MedicalRecordAddendum.ts`

| Field | Notes |
| ----- | ----- |
| `recordId`, `patientId`, `doctorId` | References |
| `reason`, `content` | Required correction text |
| `recordHash` | Source finalized-record hash used at addendum time |
| `addendumHash` | Hash of this addendum, including the previous addendum |
| `prevAddendumHash` | Previous addendum hash, forming an addendum chain |
| `chainSequence` | Per-record addendum position; unique with `recordId` |
| `hashVersion` | `1` legacy (hash stored in `recordHash`), `2` chained format |

Addenda are insert-only: the `save` hook rejects any non-new document and
query-level update/delete/bulk operations are blocked. A partial unique index on
`{ recordId, chainSequence }` serializes concurrent addenda.

## Report

`server/src/models/Report.ts`

| Field | Notes |
| ----- | ----- |
| `patientId`, `doctorId` | References |
| `recordId` | Optional link to a record |
| `category` | X-ray, MRI, CT Scan, Ultrasound, ECG, Blood Test, Other |
| `description` | Required text |
| `fileId` | Reference to `FileAsset` |
| `uploadedAt` | Upload timestamp |

Reports are immutable after creation; `save` updates and query-level
update/delete/bulk operations are blocked.

## Prescription

`server/src/models/Prescription.ts`

| Field | Notes |
| ----- | ----- |
| `patientId`, `doctorId` | References |
| `recordId` | Optional link |
| `type` | `manual` or `upload` |
| `medicines` | Array of `{ name, dosage, frequency, duration, instructions? }` |
| `notes` | Optional |
| `fileId` | Optional uploaded file |

Prescriptions are append-only; `save` updates and query-level
update/delete/bulk operations are blocked.

## FileAsset

`server/src/models/FileAsset.ts`

| Field | Notes |
| ----- | ----- |
| `originalName` | Client filename |
| `storageKey` | Unique UUID-based relative path |
| `mimeType`, `size` | Validated metadata |
| `checksum` | SHA-256 of file content |
| `ownerType` | `patient_photo`, `report`, or `prescription` |
| `patientId` | Optional owning patient |
| `uploadedBy` | Uploading user |

## AvailabilityRule / AvailabilityException

`server/src/models/AvailabilityRule.ts`

- `doctorId`, `weekday` (0-6), `startTime`, `endTime`, `slotMinutes`,
  `isActive`.
- Unique per `{ doctorId, weekday, startTime }`.

`server/src/models/AvailabilityException.ts`

- `doctorId`, `date` (`YYYY-MM-DD`), `allDay`, optional `startTime`/`endTime`,
  optional `reason`.
- Indexed by `{ doctorId, date }`.

## Appointment

`server/src/models/Appointment.ts`

| Field | Notes |
| ----- | ----- |
| `doctorId`, `patientId` | References |
| `date`, `startTime`, `endTime` | Slot values as strings |
| `status` | `booked`, `cancelled`, `completed` |
| `reason` | Optional |
| `bookedBy` | User id |

A partial unique index on `{ doctorId, date, startTime }` where
`status: "booked"` prevents double-booking.

## AuditLog

`server/src/models/AuditLog.ts`

| Field | Notes |
| ----- | ----- |
| `actorId`, `actorRole` | Who performed the action |
| `action` | Dotted action name, e.g. `record.finalize` |
| `resourceType`, `resourceId`, `patientId` | What was affected |
| `ip`, `userAgent` | Request metadata |
| `metadata` | Free-form context |

Indexed by `{ resourceType, resourceId, createdAt }` and patient. Audit writes
are best-effort and never block the primary operation. Audit rows are
append-only: `save` updates and query-level update/delete/bulk operations are
blocked.
