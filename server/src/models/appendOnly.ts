import type { Schema } from "mongoose";

/**
 * Adds query-level guards in addition to `save`, so append-only collections
 * cannot be changed through update/delete helpers or bulk operations.
 */
export function addAppendOnlyGuards(
  schema: Schema,
  message: string
): void {
  const blockMutation = (): never => {
    throw new Error(message);
  };

  schema.pre("findOneAndUpdate", async function () {
    blockMutation();
  });
  schema.pre("updateOne", async function () {
    blockMutation();
  });
  schema.pre("updateMany", async function () {
    blockMutation();
  });
  schema.pre("findOneAndDelete", async function () {
    blockMutation();
  });
  schema.pre("deleteOne", async function () {
    blockMutation();
  });
  schema.pre("deleteMany", async function () {
    blockMutation();
  });
  schema.pre("findOneAndReplace", async function () {
    blockMutation();
  });
  schema.pre("replaceOne", async function () {
    blockMutation();
  });
  schema.pre("bulkWrite", async function () {
    blockMutation();
  });
}
