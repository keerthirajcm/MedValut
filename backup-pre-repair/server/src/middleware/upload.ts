import multer from "multer";
import { env } from "../config/env";

const maxBytes = env.maxUploadMb * 1024 * 1024;

const storage = multer.memoryStorage();

export const uploadFile = multer({
  storage,
  limits: { fileSize: maxBytes, files: 1 }
}).single("file");

export const uploadPhoto = multer({
  storage,
  limits: { fileSize: maxBytes, files: 1 }
}).single("photo");
