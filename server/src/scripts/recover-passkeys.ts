import { connectOnce, disconnectFromDatabase } from "../config/seedConnection";
import { AuditLogModel } from "../models/AuditLog";
import { AuthTransactionModel } from "../models/AuthTransaction";
import { UserModel } from "../models/User";
import { WebAuthnChallengeModel } from "../models/WebAuthnChallenge";
import { WebAuthnCredentialModel } from "../models/WebAuthnCredential";

/**
 * Operator-assisted passkey recovery for a staff account that has lost every
 * registered authenticator.
 *
 * This is intentionally a maintenance script, not an HTTP endpoint. A
 * password-only self-service reset would defeat the second factor. The operator
 * must verify the person's identity out of band (in person, on a known video
 * call, or through the organisation's service desk) before running this command
 * with a reason.
 *
 * The script revokes (never deletes) every active passkey, invalidates live
 * sessions and half-finished login transactions, and forces the account back
 * through the login-time enrolment path. It does not change the password and it
 * does not create a session.
 *
 * Usage:
 *   npm run recover:passkeys -- --email doctor@medvault.local \
 *     --reason "Verified identity in person with employee ID" --confirm
 */

const USAGE =
  "Usage: npm run recover:passkeys -- --email <staff-email> --reason <out-of-band verification note> --confirm";

function readArgument(flag: string): string | null {
  const index = process.argv.indexOf(flag);

  if (index === -1 || index === process.argv.length - 1) {
    return null;
  }

  const value = process.argv[index + 1]?.trim();
  return value || null;
}

async function main(): Promise<void> {
  const email = readArgument("--email")?.toLowerCase() ?? null;
  const reason = readArgument("--reason");
  const confirmed = process.argv.includes("--confirm");

  if (!email || !reason || reason.length < 10 || !confirmed) {
    throw new Error(USAGE);
  }

  await connectOnce();

  try {
    const user = await UserModel.findOne({ email }).exec();

    if (!user) {
      throw new Error(`No account found for ${email}.`);
    }

    if (user.role !== "doctor" && user.role !== "admin") {
      throw new Error(
        "Passkey recovery only applies to doctor and admin accounts."
      );
    }

    const now = new Date();

    // Revoke, never delete: the credential history remains auditable.
    const revoked = await WebAuthnCredentialModel.updateMany(
      { userId: user._id, status: "active" },
      {
        $set: {
          status: "revoked",
          revokedAt: now,
          revokedBy: user._id
        }
      }
    ).exec();

    // Invalidate half-finished password-only login transactions.
    await AuthTransactionModel.updateMany(
      { userId: user._id, consumedAt: { $exists: false } },
      { $set: { consumedAt: now } }
    ).exec();

    // Remove outstanding WebAuthn challenges so they cannot be completed.
    await WebAuthnChallengeModel.deleteMany({ userId: user._id }).exec();

    // Kill every existing session. The account must sign in again.
    await UserModel.updateOne(
      { _id: user._id },
      { $inc: { tokenVersion: 1 } }
    ).exec();

    await AuditLogModel.create({
      actorId: user._id,
      actorRole: "operator",
      action: "auth.webauthn.recovery.reset",
      resourceType: "auth",
      resourceId: user._id,
      metadata: {
        reason,
        revokedCredentials: revoked.modifiedCount,
        sessionsInvalidated: true,
        source: "maintenance_script"
      }
    });

    console.log("[recover:passkeys] Recovery completed:", {
      email: user.email,
      role: user.role,
      revokedCredentials: revoked.modifiedCount,
      sessionsInvalidated: true,
      nextStep:
        "The user must sign in with their password and enrol a new passkey. No session was created."
    });
  } finally {
    await disconnectFromDatabase();
  }
}

main().catch((error: unknown) => {
  console.error(
    "[recover:passkeys] Failed:",
    error instanceof Error ? error.message : error
  );
  process.exitCode = 1;
});
