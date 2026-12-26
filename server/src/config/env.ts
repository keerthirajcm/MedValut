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

function readOptionalString(name: string): string | undefined {
  const value = process.env[name]?.trim();
  return value ? value : undefined;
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

function readList(name: string, fallback: string): string[] {
  return readString(name, fallback)
    .split(",")
    .map((value) => value.trim())
    .filter((value) => value.length > 0);
}

function hostFromOrigin(origin: string, fallback: string): string {
  try {
    return new URL(origin).hostname;
  } catch {
    return fallback;
  }
}

function readRpId(name: string, fallback: string): string {
  const value = readString(name, fallback).toLowerCase();

  // A WebAuthn RP ID is a bare host name. A scheme, port, path, or wildcard is
  // a configuration error that would otherwise fail only during a ceremony.
  if (
    value.includes("://") ||
    value.includes("/") ||
    value.includes(":") ||
    value.includes("*") ||
    /\s/.test(value) ||
    !/^[a-z0-9.-]+$/.test(value)
  ) {
    throw new Error(
      `${name} must be a bare host name such as localhost or medvault.example.com.`
    );
  }

  return value;
}

function readWebAuthnOrigins(
  name: string,
  fallback: string,
  rpId: string,
  isProduction: boolean
): string[] {
  return readList(name, fallback).map((value) => {
    let url: URL;

    try {
      url = new URL(value);
    } catch {
      throw new Error(`${name} contains an invalid origin: ${value}`);
    }

    if (url.protocol !== "http:" && url.protocol !== "https:") {
      throw new Error(`${name} must use http or https.`);
    }

    if (isProduction && url.protocol !== "https:") {
      throw new Error(`${name} must use https in production.`);
    }

    if (
      url.pathname !== "/" ||
      url.search ||
      url.hash ||
      url.username ||
      url.password
    ) {
      throw new Error(`${name} must contain origins only, without paths.`);
    }

    const host = url.hostname.toLowerCase();

    // WebAuthn requires the RP ID to be the origin host or a registrable
    // suffix of it. Rejecting mismatches here avoids runtime-only failures.
    if (host !== rpId && !host.endsWith(`.${rpId}`)) {
      throw new Error(
        `${name} host ${host} is not covered by WEBAUTHN_RP_ID ${rpId}.`
      );
    }

    return url.origin;
  });
}

const nodeEnv = readString("NODE_ENV", "development");
const isProduction = nodeEnv === "production";
const jwtSecret = readString("JWT_SECRET");
const qrTokenSecret = readString("QR_TOKEN_SECRET");

if (jwtSecret.length < 32) {
  throw new Error("JWT_SECRET must be at least 32 characters long.");
}

if (qrTokenSecret.length < 32) {
  throw new Error("QR_TOKEN_SECRET must be at least 32 characters long.");
}

if (qrTokenSecret === jwtSecret) {
  throw new Error("QR_TOKEN_SECRET must be different from JWT_SECRET.");
}

const clientOrigins = readList("CLIENT_ORIGIN", "http://localhost:5173");
const webauthnOrigins = readList(
  "WEBAUTHN_EXPECTED_ORIGIN",
  clientOrigins.join(",")
);
const defaultRpId = hostFromOrigin(
  webauthnOrigins[0] ?? "http://localhost:5173",
  "localhost"
);
const webauthnRpId = readRpId("WEBAUTHN_RP_ID", defaultRpId);
const webauthnExpectedOrigins = readWebAuthnOrigins(
  "WEBAUTHN_EXPECTED_ORIGIN",
  clientOrigins.join(","),
  webauthnRpId,
  isProduction
);

export const env = {
  nodeEnv,
  isProduction,
  port: readInt("PORT", 5000, 1, 65535),
  mongodbUri: readString(
    "MONGODB_URI",
    "mongodb://127.0.0.1:27017/medvault"
  ),
  clientOrigins,
  jwtSecret,
  qrTokenSecret,
  webauthnRpId,
  webauthnRpName: readString("WEBAUTHN_RP_NAME", "MedVault"),
  webauthnExpectedOrigins,
  webauthnChallengeTtlSeconds: readInt(
    "WEBAUTHN_CHALLENGE_TTL_SECONDS",
    300,
    30,
    900
  ),
  // Password verification alone only creates a short-lived pre-authentication
  // transaction. The full session is issued after the passkey ceremony.
  preAuthTtlSeconds: readInt("PREAUTH_TTL_SECONDS", 300, 60, 900),
  sessionHours: 12,
  // Temporary QR-scan access is capped at 30 minutes by policy.
  accessGrantMinutes: readInt("ACCESS_GRANT_MINUTES", 30, 1, 30),
  maxUploadMb: readInt("MAX_UPLOAD_MB", 10, 1, 50),
  storageRoot: path.resolve(__dirname, "../../../storage"),
  smtpHost: readOptionalString("SMTP_HOST"),
  smtpPort: readInt("SMTP_PORT", 587, 1, 65535),
  smtpSecure: readString("SMTP_SECURE", "false").toLowerCase() === "true",
  smtpUser: readOptionalString("SMTP_USER"),
  smtpPass: readOptionalString("SMTP_PASS"),
  smtpFrom: readString("SMTP_FROM", "MedVault <no-reply@medvault.local>"),
  appBaseUrl: readString("APP_BASE_URL", clientOrigins[0] ?? "http://localhost:5173")
} as const;
