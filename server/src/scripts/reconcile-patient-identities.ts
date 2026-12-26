import {
  connectOnce,
  disconnectFromDatabase
} from "../config/seedConnection";
import { UserModel } from "../models/User";
import { reconcilePatientIdentity } from "../services/patientIdentity.service";

/**
 * One-shot repair for historical split identities. Safe to run repeatedly:
 * every merge is guarded and no-op once the account already points at the
 * canonical clinical record.
 */
async function main(): Promise<void> {
  await connectOnce();

  try {
    const users = await UserModel.find({
      role: "patient",
      status: "active"
    })
      .sort({ createdAt: 1 })
      .exec();

    const summary = {
      scanned: users.length,
      reconciled: 0,
      conflicts: 0,
      noop: 0
    };
    const conflicts: Array<{ userId: string; email: string; reason: string }> = [];

    for (const user of users) {
      const result = await reconcilePatientIdentity(user._id.toString(), {
        actorRole: "system"
      });

      if (result.status === "reconciled") {
        summary.reconciled += 1;
        console.log(
          `[patient-reconcile] Linked ${user.email}: ${result.duplicatePatientId} -> ${result.patientId}`
        );
      } else if (result.status === "conflict") {
        summary.conflicts += 1;
        conflicts.push({
          userId: user._id.toString(),
          email: user.email,
          reason: result.reason ?? "unknown"
        });
        console.error(
          `[patient-reconcile] Conflict for ${user.email}: ${result.reason}`
        );
      } else {
        summary.noop += 1;
      }
    }

    console.log("[patient-reconcile] Summary:", summary);

    if (conflicts.length > 0) {
      console.error(
        "[patient-reconcile] Manual review required:",
        JSON.stringify(conflicts, null, 2)
      );
      process.exitCode = 1;
    }
  } finally {
    await disconnectFromDatabase();
  }
}

main().catch((error: unknown) => {
  console.error(
    "[patient-reconcile] Failed:",
    error instanceof Error ? error.message : error
  );
  process.exitCode = 1;
});
