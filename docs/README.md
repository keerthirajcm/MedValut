# MedVault Documentation

MedVault is a QR-based digital healthcare platform with a React/TypeScript
client, an Express/TypeScript API, and MongoDB persistence. These documents
describe the implemented system.

| Document | Contents |
| -------- | -------- |
| [architecture.md](architecture.md) | Monorepo layout, runtime topology, request flow, and key services |
| [data-model.md](data-model.md) | Mongoose collections, relationships, indexes, and invariants |
| [api.md](api.md) | Endpoint reference grouped by domain |
| [security.md](security.md) | Authentication, authorization, QR access, uploads, and audit controls |
| [implementation-status.md](implementation-status.md) | Completed work, test evidence, known limitations, and remaining items |
| [../PROJECT_COMPLETION_STATUS.md](../PROJECT_COMPLETION_STATUS.md) | Current module-by-module completion audit and phase status |

For setup, seed accounts, scripts, and environment variables, see the root
[`README.md`](../README.md).

## At a glance

- **Client** - React 19, React Router 7, TanStack Query, Tailwind CSS v4, Vite.
- **API** - Node.js, Express 5, TypeScript, Mongoose, Zod, JWT cookies.
- **Storage** - MongoDB for metadata; private files on disk under `storage/`.
- **Roles** - `doctor` (clinical workspace), `patient` (self-service portal),
  and `admin` (read-only oversight plus QR management).
- **Core guarantee** - finalized medical records are immutable and hash-chained;
  addenda and audit entries are append-only.
- **QR policy** - hybrid access: authors keep permanent access; other doctors
  need a 30-minute QR grant. Tokens are HMAC-SHA256-derived, never expire
  automatically, are stored only as SHA-256 hashes, and QR images are rendered per
  response.
- **Staff sign-in** - doctors and administrators must complete a mandatory WebAuthn
  passkey second factor after password verification. The password creates only a
  short-lived pre-auth transaction; the session is issued after the bound passkey
  ceremony. Only public keys and credential metadata are stored.
