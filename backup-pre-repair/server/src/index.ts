import http from "node:http";
import { app } from "./app";
import {
  connectToDatabase,
  disconnectFromDatabase
} from "./config/database";
import { env } from "./config/env";

const server = http.createServer(app);

server.on("error", (error: NodeJS.ErrnoException) => {
  if (error.code === "EADDRINUSE") {
    console.error(
      `[api] Port ${env.port} is already in use. Stop the other process or change PORT.`
    );
  } else {
    console.error("[api] HTTP server error:", error);
  }

  process.exit(1);
});

server.listen(env.port, () => {
  console.log(
    `[api] MedVault API listening on http://localhost:${env.port} (${env.nodeEnv}).`
  );
  console.log(
    `[api] Health check: http://localhost:${env.port}/api/health`
  );
});

connectToDatabase();

let isShuttingDown = false;

function shutdown(signal: string): void {
  if (isShuttingDown) {
    return;
  }

  isShuttingDown = true;
  console.log(`[api] ${signal} received. Shutting down...`);

  server.close(() => {
    disconnectFromDatabase()
      .catch((error: unknown) => {
        console.error("[api] Failed to close the MongoDB connection:", error);
      })
      .finally(() => {
        process.exit(0);
      });
  });

  setTimeout(() => {
    console.error("[api] Graceful shutdown timed out.");
    process.exit(1);
  }, 10_000).unref();
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
