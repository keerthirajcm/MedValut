import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, QrCode, RefreshCw, ShieldCheck } from "lucide-react";
import { Alert, Button, Card, Spinner } from "../../../components/ui";
import { HealthCard } from "../../../components/HealthCard";
import { patientApi } from "../../../services/api";
import type { Patient } from "../../../types/api";
import { downloadHealthCardPng, healthCardFileName } from "../../../utils/downloadHealthCard";
import { errorMessage, formatDateTime } from "../../../utils/format";

export default function PatientCardPanel({ patient }: { patient: Patient }) {
  const queryClient = useQueryClient();
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  const card = useQuery({
    queryKey: ["patient", patient.id, "card"],
    queryFn: () => patientApi.card(patient.id)
  });

  const access = useQuery({
    queryKey: ["patient", patient.id, "access"],
    queryFn: () => patientApi.access(patient.id)
  });

  const rotate = useMutation({
    mutationFn: () => patientApi.rotateQr(patient.id),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ["patient", patient.id, "card"]
      });
    }
  });

  const expiresAt = access.data?.accessExpiresAt;
  const minutesLeft = expiresAt
    ? Math.max(
        0,
        Math.round((new Date(expiresAt).getTime() - Date.now()) / 60000)
      )
    : 0;

  const handleDownload = async () => {
    if (!card.data) return;
    setDownloadError(null);
    setDownloading(true);
    try {
      await downloadHealthCardPng({
        fullName: patient.fullName,
        patientCode: patient.patientCode,
        bloodGroup: patient.bloodGroup,
        qrImage: card.data.qrImage,
        fileName: healthCardFileName(patient.patientCode)
      });
    } catch (err) {
      setDownloadError(errorMessage(err));
    } finally {
      setDownloading(false);
    }
  };

  return (
    <Card className="min-w-0">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-cyan-50 text-cyan-700">
            <QrCode className="h-4 w-4" />
          </span>
          <div>
            <h2 className="text-sm font-semibold text-navy-900">
              Identity card
            </h2>
            <p className="text-xs text-navy-500">{patient.patientCode}</p>
          </div>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[10px] font-semibold text-emerald-700">
          <ShieldCheck className="h-3 w-3" />
          Active
        </span>
      </div>

      {card.isError ? (
        <div className="mt-3">
          <Alert>{errorMessage(card.error)}</Alert>
        </div>
      ) : card.isLoading ? (
        <Spinner label="Loading card..." />
      ) : card.data ? (
        <>
          <div className="mt-4 min-w-0">
            <HealthCard
              fullName={patient.fullName}
              patientCode={patient.patientCode}
              bloodGroup={patient.bloodGroup}
              qrImage={card.data.qrImage}
            />
          </div>

          <p className="mt-2 text-center text-[10px] text-navy-400">
            Issued {formatDateTime(card.data.issuedAt)}
          </p>

          <div className="mt-3 rounded-xl bg-navy-50 px-3 py-2.5 text-xs">
            <p className="font-medium text-navy-700">
              {minutesLeft > 0
                ? `Your access expires in ${minutesLeft} min`
                : "Your scan access has expired"}
            </p>
            <p className="mt-0.5 text-navy-500">
              {expiresAt
                ? formatDateTime(expiresAt)
                : "Existing treatment relationship still applies."}
            </p>
          </div>

          <div className="mt-3 flex gap-2">
            <Button
              variant="secondary"
              size="sm"
              className="flex-1"
              loading={downloading}
              onClick={() => void handleDownload()}
            >
              <Download className="h-3.5 w-3.5" />
              Download Health Card
            </Button>
            <Button
              variant="ghost"
              size="sm"
              loading={rotate.isPending}
              onClick={() => {
                if (
                  window.confirm(
                    "Rotate this QR code? The previous card will stop working immediately."
                  )
                ) {
                  rotate.mutate();
                }
              }}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Rotate
            </Button>
          </div>
          {downloadError ? (
            <div className="mt-2">
              <Alert>{downloadError}</Alert>
            </div>
          ) : null}
          {rotate.isError ? (
            <div className="mt-2">
              <Alert>{errorMessage(rotate.error)}</Alert>
            </div>
          ) : null}
        </>
      ) : null}
    </Card>
  );
}
