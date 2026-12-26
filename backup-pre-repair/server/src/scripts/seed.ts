import { connectOnce, disconnectFromDatabase } from "../config/seedConnection";
import { DoctorModel } from "../models/Doctor";
import { UserModel } from "../models/User";
import { hashPassword } from "../utils/crypto";

function requireEnv(name: string): string {
  const value = process.env[name]?.trim();

  if (!value) {
    throw new Error(`Missing seed environment variable: ${name}`);
  }

  return value;
}

async function upsertUser(input: {
  email: string;
  name: string;
  password: string;
  role: "doctor" | "admin";
}) {
  const passwordHash = await hashPassword(input.password);
  const existing = await UserModel.findOne({ email: input.email })
    .select("+passwordHash")
    .exec();

  if (existing) {
    existing.name = input.name;
    existing.role = input.role;
    existing.passwordHash = passwordHash;
    existing.status = "active";
    existing.tokenVersion += 1;
    await existing.save();
    return existing;
  }

  return UserModel.create({
    email: input.email,
    name: input.name,
    role: input.role,
    passwordHash,
    status: "active"
  });
}

async function main(): Promise<void> {
  const adminEmail = requireEnv("SEED_ADMIN_EMAIL").toLowerCase();
  const adminPassword = requireEnv("SEED_ADMIN_PASSWORD");
  const doctorEmail = requireEnv("SEED_DOCTOR_EMAIL").toLowerCase();
  const doctorPassword = requireEnv("SEED_DOCTOR_PASSWORD");

  await connectOnce();

  const admin = await upsertUser({
    email: adminEmail,
    name: process.env.SEED_ADMIN_NAME?.trim() || "MedVault Administrator",
    password: adminPassword,
    role: "admin"
  });

  const doctorUser = await upsertUser({
    email: doctorEmail,
    name: process.env.SEED_DOCTOR_NAME?.trim() || "Dr. MedVault",
    password: doctorPassword,
    role: "doctor"
  });

  await DoctorModel.findOneAndUpdate(
    { userId: doctorUser._id },
    {
      $set: {
        userId: doctorUser._id,
        fullName: process.env.SEED_DOCTOR_NAME?.trim() || "Dr. MedVault",
        specialization:
          process.env.SEED_DOCTOR_SPECIALIZATION?.trim() || "General Medicine",
        licenseNumber:
          process.env.SEED_DOCTOR_LICENSE?.trim() || "MV-DOC-0001"
      }
    },
    { returnDocument: "after", upsert: true, setDefaultsOnInsert: true }
  ).exec();

  console.log("[seed] Admin ready:", admin.email);
  console.log("[seed] Doctor ready:", doctorUser.email);
  console.log("[seed] Sign in with the passwords from your .env file.");
}

main()
  .catch((error: unknown) => {
    console.error(
      "[seed] Failed:",
      error instanceof Error ? error.message : error
    );
    process.exitCode = 1;
  })
  .finally(async () => {
    await disconnectFromDatabase();
  });
