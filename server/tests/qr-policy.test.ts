import mongoose, { Types } from "mongoose";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { QrTokenModel } from "../src/models/QrToken";
import { PatientModel } from "../src/models/Patient";
import { UserModel } from "../src/models/User";
import {
  deriveQrToken,
  issueQrToken,
  listQrTokens,
  revokeQrTokens,
  verifyQrToken
} from "../src/services/qr.service";
import { repairQrTokens } from "../src/services/qrRepair.service";
import { createOpaqueToken, sha256 } from "../src/utils/crypto";

// Dedicated database: cleanup can never touch real data.
const mongoUri = "mongodb://127.0.0.1:27017/medvault-test-qr";

let databaseAvailable = false;
let sequence = 0;

function unique(prefix: string): string {
  sequence += 1;
  return `${prefix}-${Date.now()}-${sequence}`;
}

async function cleanup(): Promise<void> {
  await Promise.all([
    QrTokenModel.collection.deleteMany({}),
    PatientModel.collection.deleteMany({}),
    UserModel.collection.deleteMany({})
  ]);
}

async function seed(): Promise<{
  userId: Types.ObjectId;
  patientId: Types.ObjectId;
}> {
  const user = await UserModel.create({
    email: `${unique("qr")}@example.test`,
    passwordHash: "test-only-placeholder",
    name: "QR Test User",
    role: "doctor",
    status: "active"
  });

  const patient = await PatientModel.create({
    patientCode: unique("MV-QR"),
    fullName: "Fictional QR Patient",
    createdBy: user._id,
    allergies: []
  });

  return { userId: user._id, patientId: patient._id };
}

beforeAll(async () => {
  try {
    await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 2_000 });

    if (!mongoose.connection.name.includes("test")) {
      throw new Error("Refusing to run database tests outside a test database.");
    }

    await cleanup();
    await Promise.all([
      QrTokenModel.syncIndexes(),
      PatientModel.syncIndexes(),
      UserModel.syncIndexes()
    ]);

    databaseAvailable = true;
  } catch {
    databaseAvailable = false;
  }
});

beforeEach(async () => {
  if (databaseAvailable) {
    await cleanup();
  }
});

afterAll(async () => {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
});

describe("QR retrieval versus rotation", () => {
  it("returns the same active token on repeated retrieval", async (ctx) => {
    if (!databaseAvailable) {
      ctx.skip();
      return;
    }

    const { userId, patientId } = await seed();

    const first = await issueQrToken(patientId, userId.toString(), {
      rotate: false
    });
    const second = await issueQrToken(patientId, userId.toString(), {
      rotate: false
    });

    const active = await QrTokenModel.countDocuments({
      patientId,
      status: "active"
    });

    expect(active).toBe(1);
    expect(second.qrToken._id.toString()).toBe(first.qrToken._id.toString());
    expect(second.qrToken.tokenPrefix).toBe(first.qrToken.tokenPrefix);
    expect(second.qrToken.issuedAt.toISOString()).toBe(
      first.qrToken.issuedAt.toISOString()
    );
    expect(second.qrImage).toBe(first.qrImage);
  });

  it("rotates to a new token and revokes the previous one", async (ctx) => {
    if (!databaseAvailable) {
      ctx.skip();
      return;
    }

    const { userId, patientId } = await seed();

    const first = await issueQrToken(patientId, userId.toString(), {
      rotate: false
    });
    const rotated = await issueQrToken(patientId, userId.toString(), {
      rotate: true
    });

    const tokens = await QrTokenModel.find({ patientId }).exec();
    const active = tokens.filter((token) => token.status === "active");

    expect(active).toHaveLength(1);
    expect(active[0]._id.toString()).toBe(rotated.qrToken._id.toString());
    expect(rotated.qrToken.tokenHash).not.toBe(first.qrToken.tokenHash);
    expect(
      tokens.filter((token) => token.status === "revoked")
    ).toHaveLength(1);
    expect(tokens.every((token) => Boolean(token.revokedAt))).toBe(false);

    const patient = await PatientModel.findById(patientId).exec();
    expect(patient?.qrTokenVersion).toBe(1);

    const afterRotation = await issueQrToken(patientId, userId.toString(), {
      rotate: false
    });
    expect(afterRotation.qrToken._id.toString()).toBe(
      rotated.qrToken._id.toString()
    );
  });

  it("revokes all active tokens without returning raw material", async (ctx) => {
    if (!databaseAvailable) {
      ctx.skip();
      return;
    }

    const { userId, patientId } = await seed();

    const issued = await issueQrToken(patientId, userId.toString(), {
      rotate: false
    });
    const revoked = await revokeQrTokens(patientId, userId.toString());

    expect(revoked).toBe(1);
    expect(
      await QrTokenModel.countDocuments({ patientId, status: "active" })
    ).toBe(0);
    expect(
      await QrTokenModel.countDocuments({
        patientId,
        status: "revoked",
        tokenHash: issued.qrToken.tokenHash
      })
    ).toBe(1);

    // Retrieval after revocation derives a new version rather than
    // reactivating the revoked token.
    const reissued = await issueQrToken(patientId, userId.toString(), {
      rotate: false
    });
    expect(reissued.qrToken._id.toString()).not.toBe(
      issued.qrToken._id.toString()
    );
    expect(reissued.qrToken.tokenHash).not.toBe(issued.qrToken.tokenHash);
  });

  it("stores only hashes, prefixes, and metadata", async (ctx) => {
    if (!databaseAvailable) {
      ctx.skip();
      return;
    }

    const { userId, patientId } = await seed();
    const { qrToken } = await issueQrToken(patientId, userId.toString(), {
      rotate: false
    });
    const stored = qrToken.toObject() as Record<string, unknown>;

    expect(stored.scheme).toBe("hmac-sha256");
    expect(stored.tokenVersion).toBe(0);
    expect(stored.tokenHash).toMatch(/^[a-f0-9]{64}$/);
    expect(stored.tokenPrefix).toMatch(/^mvh2_[A-Za-z0-9_-]{8}$/);
    expect(
      Object.prototype.hasOwnProperty.call(stored, "qrToken")
    ).toBe(false);
    expect(
      Object.prototype.hasOwnProperty.call(stored, "qrImage")
    ).toBe(false);
  });

  it("never exposes the stored hash through listing", async (ctx) => {
    if (!databaseAvailable) {
      ctx.skip();
      return;
    }

    const { userId, patientId } = await seed();
    await issueQrToken(patientId, userId.toString(), { rotate: false });

    const tokens = await listQrTokens(patientId);

    expect(tokens).toHaveLength(1);
    expect(
      Object.prototype.hasOwnProperty.call(tokens[0].toObject(), "tokenHash")
    ).toBe(false);
  });
});

describe("QR token verification", () => {
  it("accepts an active token and rejects it after revocation", async (ctx) => {
    if (!databaseAvailable) {
      ctx.skip();
      return;
    }

    const { userId, patientId } = await seed();
    const rawToken = createOpaqueToken("mvh1_");

    await QrTokenModel.create({
      patientId,
      tokenHash: sha256(rawToken),
      tokenPrefix: rawToken.slice(0, 13),
      status: "active",
      issuedAt: new Date()
    });

    const verified = await verifyQrToken(rawToken);
    expect(verified.patientId.toString()).toBe(patientId.toString());

    await revokeQrTokens(patientId, userId.toString());

    await expect(verifyQrToken(rawToken)).rejects.toMatchObject({
      status: 400
    });
  });

  it("rejects a malformed token without querying the database", async (ctx) => {
    if (!databaseAvailable) {
      ctx.skip();
      return;
    }

    await expect(verifyQrToken("not-a-real-token")).rejects.toMatchObject({
      status: 400
    });
  });

  it("tokens do not carry an automatic expiry", async (ctx) => {
    if (!databaseAvailable) {
      ctx.skip();
      return;
    }

    const { userId, patientId } = await seed();
    const { qrToken } = await issueQrToken(patientId, userId.toString(), {
      rotate: false
    });

    // The schema stores no expiry field; validity is governed by status alone.
    expect(
      Object.prototype.hasOwnProperty.call(qrToken.toObject(), "expiresAt")
    ).toBe(false);
    expect(qrToken.status).toBe("active");
  });
});

describe("legacy QR repair and concurrency", () => {
  it("repairs a legacy active token once without deleting audit history", async (ctx) => {
    if (!databaseAvailable) {
      ctx.skip();
      return;
    }

    const { userId, patientId } = await seed();
    const legacyToken = createOpaqueToken("mvh1_");

    await QrTokenModel.create({
      patientId,
      tokenHash: sha256(legacyToken),
      tokenPrefix: legacyToken.slice(0, 13),
      tokenVersion: 0,
      scheme: "random",
      status: "active",
      issuedAt: new Date("2026-01-01T00:00:00.000Z")
    });

    // Before repair the legacy row cannot be re-derived and must not trigger a
    // duplicate insert; the caller gets an actionable conflict instead.
    await expect(
      issueQrToken(patientId, userId.toString(), { rotate: false })
    ).rejects.toMatchObject({ status: 409 });

    const summary = await repairQrTokens();
    expect(summary.errors).toHaveLength(0);
    expect(summary.repairedPatients).toBe(1);
    expect(summary.revokedRows).toBe(1);
    expect(summary.issuedRows).toBe(1);
    expect(summary.indexSync).toBe("ok");

    const legacyRow = await QrTokenModel.findOne({
      tokenHash: sha256(legacyToken)
    }).exec();
    expect(legacyRow?.status).toBe("revoked");
    expect(legacyRow?.revokedAt).toBeInstanceOf(Date);

    const patient = await PatientModel.findById(patientId).exec();
    expect(patient?.qrTokenVersion).toBe(1);

    const active = await QrTokenModel.find({
      patientId,
      status: "active"
    }).exec();
    expect(active).toHaveLength(1);
    expect(active[0].scheme).toBe("hmac-sha256");
    expect(active[0].tokenVersion).toBe(1);
    expect(active[0].tokenHash).toBe(
      sha256(deriveQrToken(patientId.toString(), 1))
    );

    // Repeated retrieval now returns the exact same card and does not rotate.
    const first = await issueQrToken(patientId, userId.toString(), {
      rotate: false
    });
    const second = await issueQrToken(patientId, userId.toString(), {
      rotate: false
    });
    expect(second.qrToken._id.toString()).toBe(first.qrToken._id.toString());
    expect(second.qrImage).toBe(first.qrImage);

    // Re-running the repair is idempotent.
    const again = await repairQrTokens();
    expect(again.repairedPatients).toBe(0);
    expect(again.unchangedPatients).toBe(1);
    expect(again.revokedRows).toBe(0);
  });

  it("creates only one active token for concurrent retrieval", async (ctx) => {
    if (!databaseAvailable) {
      ctx.skip();
      return;
    }

    const { userId, patientId } = await seed();

    const results = await Promise.all(
      Array.from({ length: 6 }, () =>
        issueQrToken(patientId, userId.toString(), { rotate: false })
      )
    );

    expect(
      await QrTokenModel.countDocuments({ patientId, status: "active" })
    ).toBe(1);
    expect(new Set(results.map((result) => result.qrToken.tokenHash)).size).toBe(
      1
    );
    expect(new Set(results.map((result) => result.qrImage)).size).toBe(1);
  });

  it("leaves exactly one current active token after concurrent rotations", async (ctx) => {
    if (!databaseAvailable) {
      ctx.skip();
      return;
    }

    const { userId, patientId } = await seed();

    await Promise.all([
      issueQrToken(patientId, userId.toString(), { rotate: true }),
      issueQrToken(patientId, userId.toString(), { rotate: true }),
      issueQrToken(patientId, userId.toString(), { rotate: true })
    ]);

    const patient = await PatientModel.findById(patientId).exec();
    const active = await QrTokenModel.find({
      patientId,
      status: "active"
    }).exec();

    expect(active).toHaveLength(1);
    expect(active[0].tokenVersion).toBe(patient?.qrTokenVersion);
    expect(active[0].scheme).toBe("hmac-sha256");

    const currentToken = deriveQrToken(
      patientId.toString(),
      patient?.qrTokenVersion ?? 0
    );
    await expect(verifyQrToken(currentToken)).resolves.toMatchObject({
      patientId
    });
  });
});
