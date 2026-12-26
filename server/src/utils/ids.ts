import { Types } from "mongoose";
import { HttpError } from "./httpError";

export function assertObjectId(value: unknown): string {
  const id = Array.isArray(value) ? value[0] : value;

  if (typeof id !== "string" || !/^[a-f0-9]{24}$/i.test(id)) {
    throw new HttpError(400, "Invalid identifier.");
  }

  return id;
}

export function optionalObjectId(value?: string): Types.ObjectId | undefined {
  return value ? new Types.ObjectId(value) : undefined;
}

export function refId(value: unknown): string {
  if (
    value &&
    typeof value === "object" &&
    "_id" in value &&
    (value as { _id?: Types.ObjectId })._id
  ) {
    return String((value as { _id: Types.ObjectId })._id);
  }

  return String(value);
}
