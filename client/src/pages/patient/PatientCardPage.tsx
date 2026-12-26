import { useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Download, IdCard, QrCode, ShieldCheck } from "lucide-react";
import { HealthCard } from "../../components/HealthCard";
import {
  Alert,
  Button,
  Card,
  PageHeader,
  Spinner
} from "../../components/ui";
import { ApiError, patientPortalApi } from "../../services/api";
import {
  downloadHealthCardPdf,
  downloadHealthCardPng,
  healthCardFileName
} from "../../utils/downloadHealthCard";
import { errorMessage, formatDateTime } from "../../utils/format";

function cardErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 401) {
      return "Your session has expired. Please sign in again to view your identity card.";
    }

    if (error.status === 403) {
      return "You do not have permission to view this identity card.";
    }

    if (error.status >= 500) {
      return "The identity card service is temporarily unavailable. Please try again in a moment.";
    }
  }

  return errorMessage(error);
}

export default function PatientCardPage() {
  const cardRef = useRef<HTMLDivElement>(null);
  const [downloading, setDownloading] = useState<"png" | "pdf" | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  const card = useQuery({
    queryKey: ["patient-portal", "card"],
    queryFn: patientPortalApi.card,
    refetchOnWindowFocus: false
  });

  const handleDownload = async (format: "png" | "pdf") => {
    if (!card.data) return;
    setDownloadError(null);
    setDownloading(format);
    try {
      const { patient, qrImage } = card.data;
      const payload = {
        fullName: patient.fullName,
        patientCode: patient.patientCode,
        bloodGroup: patient.bloodGroup,
        qrImage,
        fileName: healthCardFileName(patient.patientCode)
      };
      if (format === "pdf") {
        await downloadHealthCardPdf(payload);
      } else {
        await downloadHealthCardPng(payload);
      }
    } catch (err) {
      setDownloadError(errorMessage(err));
    } finally {
      setDownloading(null);
    }
  };

  if (card.isError) {
    return (
      <div className="space-y-4">
        <PageHeader eyebrow="Patient portal" title="Identity card" />
        <Alert>
          <div className="space-y-2">
            <p>{cardErrorMessage(card.error)}</p>
            <Button
              variant="ghost"
              size="sm"
              loading={card.isFetching}
              onClick={() => void card.refetch()}
            >
              Try again
            </Button>
          </div>
        </Alert>
      </div>
    );
  }

  if (card.isLoading || !card.data) {
    return <Spinner label="Preparing your identity card..." />;
  }

  const { patient, qrImage, issuedAt } = card.data;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Patient portal"
        title="Identity card"
        description="Present this health card to a doctor so they can verify your MedVault identity and request time-limited access."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              size="sm"
              loading={downloading === "pdf"}
              disabled={downloading !== null}
              onClick={() => void handleDownload("pdf")}
            >
              <Download className="h-4 w-4" />
              Download PDF
            </Button>
            <Button
              size="sm"
              loading={downloading === "png"}
              disabled={downloading !== null}
              onClick={() => void handleDownload("png")}
            >
              <Download className="h-4 w-4" />
              Download Health Card
            </Button>
          </div>
        }
      />

      {downloadError ? <Alert>{downloadError}</Alert> : null}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-3">
          <div className="overflow-x-auto pb-2">
            <div className="min-w-[320px]">
              <HealthCard
                ref={cardRef}
                fullName={patient.fullName}
                patientCode={patient.patientCode}
                bloodGroup={patient.bloodGroup}
                qrImage={qrImage}
              />
            </div>
          </div>
          <p className="text-xs text-navy-500">
            <span className="inline-flex items-center gap-1.5">
              <IdCard className="h-3.5 w-3.5 text-navy-400" />
              Issued {formatDateTime(issuedAt)}. The QR code stays the same until a doctor or administrator rotates it.
            </span>
          </p>
        </div>

        <div className="space-y-4">
          <Card>
            <div className="flex items-center gap-2">
              <span className="grid h-9 w-9 place-items-center rounded-xl bg-cyan-50 text-cyan-700">
                <QrCode className="h-4 w-4" />
              </span>
              <div>
                <h2 className="text-sm font-semibold text-navy-900">
                  How your QR works
                </h2>
                <p className="text-xs text-navy-500">Hybrid access policy</p>
              </div>
            </div>
            <ul className="mt-3 space-y-2 text-sm text-navy-600">
              <li>Your registering doctor has permanent access to your card.</li>
              <li>
                Other doctors receive a 30-minute access grant after scanning.
              </li>
              <li>QR codes never expire automatically - they stay valid until rotated or revoked.</li>
              <li>Only a SHA-256 hash of the token is stored, never the image.</li>
            </ul>
          </Card>

          <Card>
            <div className="flex items-start gap-2 text-xs text-navy-600">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
              <p>
                Rotation is restricted to the doctor who registered you or a
                MedVault administrator. Contact them if you believe your card
                has been shared inappropriately.
              </p>
            </div>
            <div className="mt-4 grid gap-2">
              <Button
                variant="secondary"
                className="w-full"
                loading={downloading === "png"}
                disabled={downloading !== null}
                onClick={() => void handleDownload("png")}
              >
                <Download className="h-4 w-4" />
                Download PNG
              </Button>
              <Button
                variant="ghost"
                className="w-full"
                loading={downloading === "pdf"}
                disabled={downloading !== null}
                onClick={() => void handleDownload("pdf")}
              >
                <Download className="h-4 w-4" />
                Download PDF
              </Button>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
