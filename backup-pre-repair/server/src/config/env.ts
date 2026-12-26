import path from "node:path";
import dotenv from "dotenv";

dotenv.config({
  path: path.resolve(__dirname, "../../../.env"),
  quiet: true
});

function readString(name: string, fallback?: string): string {
  const value = process.env[name]?.trim();

  if (value) {
    return value;
  }

  if (fallback !== undefined) {
    return fallback;
  }

  throw new Error(`Missing required environment variable: ${name}`);
}

function readInt(
  name: string,
  fallback: number,
  min: number,
  max: number
): number {
  const raw = readString(name, String(fallback));
  const value = Number.parseInt(raw, 10);

  if (!Number.isInteger(value) || value < min || value > max) {
    throw new Error(`${name} must be an integer between ${min} and ${max}.`);
  }

  return value;
}

const nodeEnv = readString("NODE_ENV", "development");
const jwtSecret = readString("JWT_SECRET");

if (jwtSecret.length < 32) {
  throw new Error("JWT_SECRET must be at least 32 characters long.");
}

export const env = {
  nodeEnv,
  isProduction: nodeEnv === "production",
  port: readInt("PORT", 5000, 1, 65535),
  mongodbUri: readString(
    "MONGODB_URI",
    "mongodb://127.0.0.1:27017/medvault"
  ),
  clientOrigins: readString("CLIENT_ORIGIN", "http://localhost:5173")
    .split(",")
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0),
  jwtSecret,
  sessionHours: 12,
  accessGrantMinutes: readInt("ACCESS_GRANT_MINUTES", 30, 1, 1440),
  maxUploadMb: readInt("MAX_UPLOAD_MB", 10, 1, 50),
  storageRoot: path.resolve(__dirname, "../../../storage")
} as const;
