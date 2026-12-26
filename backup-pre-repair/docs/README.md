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

For setup, seed accounts, scripts, and environment variables, see the root
[`README.md`](../README.md).

## At a glance

- **Client** - React 19, React Router 7, TanStack Query, Tailwind CSS v4, Vite.
- **API** - Node.js, Express 5, TypeScript, Mongoose, Zod, JWT cookies.
- **Storage** - MongoDB for metadata; private files on disk under `storage/`.
- **Roles** - `doctor` (full clinical workspace) and `admin` (read-only
  finalized records plus QR card management).
- **Core guarantee** - finalized medical records are immutable and hash-chained;
  addenda and audit entries are append-only.
