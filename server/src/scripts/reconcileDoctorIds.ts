import { connectOnce, disconnectFromDatabase } from "../config/seedConnection";
import { backfillLegacyDoctorIds, getDoctorIdState } from "../services/doctorId.service";

async function main(): Promise<void> {
  await connectOnce();
  const before = await getDoctorIdState();
  const result = await backfillLegacyDoctorIds();
  const after = await getDoctorIdState();
  console.log(
    `[doctor-ids] Before: counter=${before.counterSeq}, highest assigned=${before.maxAssigned}`
  );
  console.log(
    `[doctor-ids] Legacy doctors assigned: ${result.updated}. Next ID sequence: ${after.next}.`
  );
}

main()
  .catch((error: unknown) => {
    console.error(
      "[doctor-ids] Failed:",
      error instanceof Error ? error.message : error
    );
    process.exitCode = 1;
  })
  .finally(async () => {
    await disconnectFromDatabase();
  });
