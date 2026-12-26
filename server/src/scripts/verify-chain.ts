import {
  connectOnce,
  disconnectFromDatabase
} from "../config/seedConnection";
import { MedicalRecordModel } from "../models/MedicalRecord";
import { verifyRecordChain } from "../services/chain.service";

/**
 * Recomputes stored hash chains. With a record id argument, verifies that
 * record; otherwise verifies every finalized record. Exits non-zero when any
 * chain is invalid.
 */
async function verify(recordId?: string): Promise<boolean> {
  if (recordId) {
    const record = await MedicalRecordModel.findById(recordId).exec();

    if (!record || record.status !== "finalized") {
      console.error(`Finalized record not found: ${recordId}`);
      return false;
    }

    const result = await verifyRecordChain(record);
    console.log(JSON.stringify(result, null, 2));
    return result.valid;
  }

  const records = await MedicalRecordModel.find({ status: "finalized" })
    .sort({ patientId: 1, chainSequence: 1, finalizedAt: 1 })
    .exec();

  if (records.length === 0) {
    console.log("No finalized records to verify.");
    return true;
  }

  let invalid = 0;

  for (const record of records) {
    const result = await verifyRecordChain(record);

    if (!result.valid) {
      invalid += 1;
    }

    console.log(
      `${result.valid ? "OK  " : "FAIL"} record=${record._id.toString()} ` +
        `patient=${record.patientId.toString()} ` +
        `sequence=${record.chainSequence ?? "legacy"} ` +
        `hashVersion=${record.hashVersion ?? 1}`
    );
  }

  console.log(
    `\nVerified ${records.length} finalized record(s); ${invalid} invalid.`
  );

  return invalid === 0;
}

async function main(): Promise<void> {
  await connectOnce();

  try {
    const valid = await verify(process.argv[2]);
    process.exitCode = valid ? 0 : 1;
  } finally {
    await disconnectFromDatabase();
  }
}

void main().catch((error: unknown) => {
  console.error(
    error instanceof Error ? error.message : "Chain verification failed."
  );
  process.exitCode = 1;
});
