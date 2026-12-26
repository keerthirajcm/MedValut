import {
  connectOnce,
  disconnectFromDatabase
} from "../config/seedConnection";
import { repairQrTokens } from "../services/qrRepair.service";

async function main(): Promise<void> {
  await connectOnce();

  try {
    const summary = await repairQrTokens();

    console.log("[qr-repair] Summary:", {
      scannedPatients: summary.scannedPatients,
      repairedPatients: summary.repairedPatients,
      unchangedPatients: summary.unchangedPatients,
      revokedRows: summary.revokedRows,
      issuedRows: summary.issuedRows,
      errors: summary.errors.length,
      indexSync: summary.indexSync
    });

    if (summary.errors.length > 0) {
      for (const error of summary.errors) {
        console.error(
          `[qr-repair] Patient ${error.patientId} could not be repaired: ${error.message}`
        );
      }
      process.exitCode = 1;
    }

    if (summary.indexSync === "failed") {
      console.error(
        `[qr-repair] Index sync failed: ${summary.indexSyncError ?? "unknown error"}`
      );
      process.exitCode = 1;
    }
  } finally {
    await disconnectFromDatabase();
  }
}

main().catch((error: unknown) => {
  console.error(
    "[qr-repair] Failed:",
    error instanceof Error ? error.message : error
  );
  process.exitCode = 1;
});
