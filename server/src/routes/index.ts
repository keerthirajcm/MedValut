import { Router } from "express";
import { adminRouter } from "./admin.routes";
import { authRouter } from "./auth.routes";
import { doctorRouter } from "./doctor.routes";
import { fileRouter } from "./file.routes";
import { healthRouter } from "./health.routes";
import { patientCardRouter, patientRouter, qrRouter } from "./patient.routes";
import { patientPortalRouter } from "./patientPortal.routes";
import { recordRouter } from "./record.routes";
import { webauthnRouter } from "./webauthn.routes";

export const apiRouter = Router();

apiRouter.use("/health", healthRouter);
apiRouter.use("/auth", authRouter);
apiRouter.use("/webauthn", webauthnRouter);
apiRouter.use("/patient", patientPortalRouter);
apiRouter.use("/patients", patientCardRouter);
apiRouter.use("/patients", patientRouter);
apiRouter.use("/qr", qrRouter);
apiRouter.use("/records", recordRouter);
apiRouter.use("/doctor", doctorRouter);
apiRouter.use("/admin", adminRouter);
apiRouter.use("/", fileRouter);
