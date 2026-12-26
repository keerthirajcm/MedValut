import multer from "multer";
import { env } from "../config/env";
import { HttpError } from "../utils/httpError";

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

const applicationDocFields = [
  { name: "profilePhoto", maxCount: 1 },
  { name: "medicalDegree", maxCount: 1 },
  { name: "medicalCouncilRegistration", maxCount: 1 },
  { name: "governmentId", maxCount: 1 },
  { name: "specializationCertificate", maxCount: 1 },
  { name: "postgraduateCertificate", maxCount: 1 },
  { name: "experienceCertificate", maxCount: 1 },
  { name: "hospitalAffiliationCertificate", maxCount: 1 },
  { name: "supportingDocuments", maxCount: 5 }
];

const applicationDocMimeTypes = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png"
]);
const photoMimeTypes = new Set(["image/jpeg", "image/png"]);

export const uploadDoctorApplicationFiles = multer({
  storage,
  limits: { fileSize: maxBytes, files: 13 },
  fileFilter: (_req, file, callback) => {
    const allowed = file.fieldname === "profilePhoto" ? photoMimeTypes : applicationDocMimeTypes;
    if (!allowed.has(file.mimetype)) {
      callback(
        new HttpError(
          400,
          file.fieldname === "profilePhoto"
            ? "Profile photo must be a JPEG or PNG image."
            : "Documents must be PDF, JPEG, or PNG files."
        )
      );
      return;
    }
    callback(null, true);
  }
}).fields(applicationDocFields);

export type DoctorApplicationUploadFiles = {
  profilePhoto?: Express.Multer.File[];
  medicalDegree?: Express.Multer.File[];
  medicalCouncilRegistration?: Express.Multer.File[];
  governmentId?: Express.Multer.File[];
  specializationCertificate?: Express.Multer.File[];
  postgraduateCertificate?: Express.Multer.File[];
  experienceCertificate?: Express.Multer.File[];
  hospitalAffiliationCertificate?: Express.Multer.File[];
  supportingDocuments?: Express.Multer.File[];
};
