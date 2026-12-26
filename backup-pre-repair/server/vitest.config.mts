import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    env: {
      NODE_ENV: "test",
      JWT_SECRET: "test-only-secret-that-is-at-least-32-characters",
      MONGODB_URI: "mongodb://127.0.0.1:27017/medvault-test",
      CLIENT_ORIGIN: "http://localhost:5173"
    }
  }
});
