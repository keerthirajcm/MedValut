import { createHash } from "node:crypto";
import { promises as fs } from "node:fs";
import type { Response } from "express";
import type { FileAssetDocument } from "../models/FileAsset";
import { resolveStoragePath } from "../services/storage.service";
import { HttpError } from "./httpError";

export async function sendStoredFile(
  res: Response,
  file: FileAssetDocument,
  download = false
): Promise<void> {
  const absolutePath = resolveStoragePath(file.storageKey);

  let contents: Buffer;

  try {
    contents = await fs.readFile(absolutePath);
  } catch {
    throw new HttpError(404, "The stored file could not be found.");
  }

  const checksum = createHash("sha256").update(contents).digest("hex");

  if (contents.length !== file.size || checksum !== file.checksum) {
    throw new HttpError(
      500,
      "The stored file failed its integrity check and was not served."
    );
  }

  const disposition = download ? "attachment" : "inline";
  const encodedName = encodeURIComponent(file.originalName);

  res.setHeader("Content-Type", file.mimeType);
  res.setHeader("Content-Length", String(contents.length));
  res.setHeader(
    "Content-Disposition",
    `${disposition}; filename*=UTF-8''${encodedName}`
  );
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");

  res.end(contents);
}
