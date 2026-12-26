import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    testTimeout: 30_000,
    hookTimeout: 30_000,
    env: {
      NODE_ENV: "test",
      JWT_SECRET: "test-only-secret-that-is-at-least-32-characters",
      QR_TOKEN_SECRET: "test-only-qr-secret-that-is-at-least-32-characters",
      MONGODB_URI: "mongodb://127.0.0.1:27017/medvault-test",
      CLIENT_ORIGIN: "http://localhost:5173",
      WEBAUTHN_RP_ID: "localhost",
      WEBAUTHN_RP_NAME: "MedVault Test",
      WEBAUTHN_EXPECTED_ORIGIN: "http://localhost:5173"
    }
  }
});
