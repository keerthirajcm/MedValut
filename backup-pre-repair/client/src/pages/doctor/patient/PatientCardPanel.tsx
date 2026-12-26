import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, QrCode, RefreshCw, ShieldCheck } from "lucide-react";
import { Alert, Button, Card, Spinner } from "../../../components/ui";
import { patientApi } from "../../../services/api";
import type { Patient } from "../../../types/api";
import { errorMessage, formatDateTime } from "../../../utils/format";

export default function PatientCardPanel({ patient }: { patient: Patient }) {
  const queryClient = useQueryClient();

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

  return (
    <Card>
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
        <Spinner label="Loading card…" />
      ) : card.data ? (
        <>
          <div className="mt-4 rounded-2xl bg-gradient-to-br from-navy-950 to-navy-800 p-4 text-white">
            <div className="flex items-center justify-between text-[10px] uppercase tracking-[0.16em] text-navy-300">
              <span>MedVault · Patient</span>
              <span>{patient.bloodGroup ?? "—"}</span>
            </div>
            <p className="mt-3 text-base font-semibold">{patient.fullName}</p>
            <p className="text-xs text-navy-300">{patient.patientCode}</p>
            <div className="mt-3 rounded-xl bg-white p-2">
              <img
                src={card.data.qrImage}
                alt={`QR code for ${patient.fullName}`}
                className="mx-auto w-36"
              />
            </div>
            <p className="mt-2 text-center text-[10px] text-navy-300">
              Issued {formatDateTime(card.data.issuedAt)}
            </p>
          </div>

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
            <a
              href={card.data.qrImage}
              download={`${patient.patientCode}-qr.png`}
              className="flex-1"
            >
              <Button variant="secondary" size="sm" className="w-full">
                <Download className="h-3.5 w-3.5" />
                Download
              </Button>
            </a>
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
