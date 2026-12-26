import { createHash, randomUUID } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import { Types } from "mongoose";
import { FileAssetModel, type FileOwnerType } from "../models/FileAsset";
import { env } from "../config/env";
import { HttpError } from "../utils/httpError";

const MAGIC_SIGNATURES: Record<string, Buffer[]> = {
  "application/pdf": [Buffer.from("%PDF", "ascii")],
  "image/jpeg": [Buffer.from([0xff, 0xd8, 0xff])],
  "image/png": [
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  ]
};

const EXTENSIONS: Record<string, string> = {
  "application/pdf": ".pdf",
  "image/jpeg": ".jpg",
  "image/png": ".png"
};

function validateMagicBytes(file: Express.Multer.File): void {
  if (!file || file.size === 0) {
    throw new HttpError(400, "The uploaded file is empty.");
  }

  const signatures = MAGIC_SIGNATURES[file.mimetype];
  if (!signatures) {
    throw new HttpError(400, "Unsupported file type. Upload a PDF, JPEG, or PNG file.");
  }
  const matches = signatures.some((signature) =>
    file.buffer.subarray(0, signature.length).equals(signature)
  );
  if (!matches) {
    throw new HttpError(400, "The file contents do not match its declared type.");
  }
}

export async function persistUpload(input: {
  file: Express.Multer.File;
  ownerType: FileOwnerType;
  patientId?: Types.ObjectId | string;
  applicationId?: Types.ObjectId | string;
  uploadedBy?: string;
  uploadedByRole?: "doctor" | "admin" | "patient" | "applicant";
  subdirectory: string;
}): Promise<Types.ObjectId> {
  validateMagicBytes(input.file);
  if (input.ownerType !== "doctor_application_document" && !input.patientId) {
    throw new HttpError(400, "A patient is required for this file.");
  }
  const extension = EXTENSIONS[input.file.mimetype];
  const storageKey = path.posix.join(input.subdirectory, `${randomUUID()}${extension}`);
  const absolutePath = path.join(env.storageRoot, storageKey);
  await fs.mkdir(path.dirname(absolutePath), { recursive: true });
  await fs.writeFile(absolutePath, input.file.buffer);
  const checksum = createHash("sha256").update(input.file.buffer).digest("hex");

  const asset = await FileAssetModel.create({
    originalName: path.basename(input.file.originalname),
    storageKey,
    mimeType: input.file.mimetype,
    size: input.file.size,
    checksum,
    ownerType: input.ownerType,
    patientId: input.patientId ? new Types.ObjectId(input.patientId) : undefined,
    applicationId: input.applicationId ? new Types.ObjectId(input.applicationId) : undefined,
    uploadedBy: input.uploadedBy ? new Types.ObjectId(input.uploadedBy) : undefined,
    uploadedByRole: input.uploadedByRole
  });

  return asset._id;
}

export async function unlinkStoredUpload(fileId: Types.ObjectId): Promise<void> {
  const file = await FileAssetModel.findById(fileId).select("storageKey").exec();
  if (!file) return;
  try {
    await fs.unlink(resolveStoragePath(file.storageKey));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
      console.error("[storage] Failed to remove orphaned upload:", error);
    }
  }
}

export function resolveStoragePath(storageKey: string): string {
  const absolutePath = path.resolve(env.storageRoot, storageKey);
  const root = path.resolve(env.storageRoot);
  if (absolutePath !== root && !absolutePath.startsWith(`${root}${path.sep}`)) {
    throw new HttpError(400, "Invalid storage reference.");
  }
  return absolutePath;
}
