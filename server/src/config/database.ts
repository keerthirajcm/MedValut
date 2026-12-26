import mongoose from "mongoose";
import { env } from "./env";

const RETRY_DELAY_MS = 5_000;

let retryTimer: NodeJS.Timeout | null = null;
let isShuttingDown = false;

export type DatabaseStatus =
  | "connected"
  | "connecting"
  | "disconnecting"
  | "disconnected";

export function getDatabaseStatus(): DatabaseStatus {
  switch (mongoose.connection.readyState) {
    case 1:
      return "connected";
    case 2:
      return "connecting";
    case 3:
      return "disconnecting";
    default:
      return "disconnected";
  }
}

async function connect(): Promise<void> {
  retryTimer = null;

  try {
    await mongoose.connect(env.mongodbUri, {
      serverSelectionTimeoutMS: 5_000
    });

    console.log(
      `[db] Connected to MongoDB database "${mongoose.connection.name}".`
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`[db] MongoDB connection failed: ${message}`);

    if (!isShuttingDown) {
      console.warn(
        `[db] Retrying in ${RETRY_DELAY_MS / 1_000}s. Is MongoDB running?`
      );
      retryTimer = setTimeout(() => {
        void connect();
      }, RETRY_DELAY_MS);
    }
  }
}

/**
 * Starts the MongoDB connection in the background. A failed initial connection
 * does not stop the HTTP server; it is retried until MongoDB becomes available.
 */
export function connectToDatabase(): void {
  mongoose.connection.on("disconnected", () => {
    console.warn("[db] MongoDB disconnected.");
  });

  mongoose.connection.on("reconnected", () => {
    console.log("[db] MongoDB reconnected.");
  });

  mongoose.connection.on("error", (error) => {
    console.error(`[db] MongoDB error: ${error.message}`);
  });

  void connect();
}

export async function disconnectFromDatabase(): Promise<void> {
  isShuttingDown = true;

  if (retryTimer) {
    clearTimeout(retryTimer);
    retryTimer = null;
  }

  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
    console.log("[db] MongoDB connection closed.");
  }
}
