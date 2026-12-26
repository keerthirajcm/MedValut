import mongoose from "mongoose";
import { env } from "./env";

/**
 * One-shot connection used by maintenance scripts (seed). It fails fast instead
 * of scheduling retries.
 */
export async function connectOnce(): Promise<void> {
  await mongoose.connect(env.mongodbUri, {
    serverSelectionTimeoutMS: 10_000
  });
}

export async function disconnectFromDatabase(): Promise<void> {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
}
