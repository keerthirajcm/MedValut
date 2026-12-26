import { useQuery } from "@tanstack/react-query";
import { Download, Pill, ShieldCheck } from "lucide-react";
import {
  Alert,
  Card,
  EmptyState,
  PageHeader,
  Spinner
} from "../../components/ui";
import { downloadUrl, patientPortalApi } from "../../services/api";
import { errorMessage, formatDate } from "../../utils/format";
import { resolveRef } from "../../utils/refs";

export default function PatientPrescriptionsPage() {
  const prescriptions = useQuery({
    queryKey: ["patient-portal", "prescriptions"],
    queryFn: patientPortalApi.prescriptions
  });

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Patient portal"
        title="Prescriptions"
        description="Medications prescribed by your care team, with dosage instructions."
      />

      <Card>
        {prescriptions.isError ? (
          <Alert>{errorMessage(prescriptions.error)}</Alert>
        ) : prescriptions.isLoading ? (
          <Spinner label="Loading prescriptions…" />
        ) : prescriptions.data && prescriptions.data.prescriptions.length > 0 ? (
          <div className="space-y-3">
            {prescriptions.data.prescriptions.map((prescription) => {
              const doctor = resolveRef(prescription.doctorId);
              return (
                <div
                  key={prescription.id}
                  className="rounded-xl border border-navy-900/8 px-4 py-3"
                >
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="grid h-9 w-9 place-items-center rounded-full bg-emerald-50 text-emerald-700">
                      <Pill className="h-4 w-4" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-navy-900">
                        {prescription.type === "upload"
                          ? "Uploaded prescription"
                          : prescription.medicines
                              .map((medicine) => medicine.name)
                              .join(", ") || "Prescription"}
                      </p>
                      <p className="text-[11px] text-navy-400">
                        {doctor?.fullName ?? "Care team"} ·{" "}
                        {formatDate(prescription.issuedAt)}
                      </p>
                    </div>
                    {prescription.fileId ? (
                      <a
                        href={downloadUrl(
                          `/patient/prescriptions/${prescription.id}/file`
                        )}
                        className="inline-flex items-center gap-1.5 rounded-full border border-navy-900/10 px-3 py-1.5 text-xs font-semibold text-navy-700 transition hover:bg-navy-50"
                      >
                        <Download className="h-3.5 w-3.5" />
                        Download
                      </a>
                    ) : null}
                  </div>

                  {prescription.medicines.length > 0 ? (
                    <ul className="mt-3 grid gap-2 sm:grid-cols-2">
                      {prescription.medicines.map((medicine, index) => (
                        <li
                          key={`${prescription.id}-${index}`}
                          className="rounded-lg bg-navy-50 px-3 py-2 text-xs"
                        >
                          <p className="font-semibold text-navy-800">
                            {medicine.name}
                          </p>
                          <p className="text-navy-500">
                            {medicine.dosage} · {medicine.frequency} ·{" "}
                            {medicine.duration}
                          </p>
                          {medicine.instructions ? (
                            <p className="mt-0.5 text-navy-400">
                              {medicine.instructions}
                            </p>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  ) : null}

                  {prescription.notes ? (
                    <p className="mt-2 rounded-lg bg-navy-50 px-3 py-2 text-xs text-navy-600">
                      {prescription.notes}
                    </p>
                  ) : null}
                </div>
              );
            })}
          </div>
        ) : (
          <EmptyState
            title="No prescriptions yet"
            description="Prescriptions issued by your care team will appear here."
          />
        )}
      </Card>

      <p className="flex items-center justify-center gap-1.5 text-center text-xs text-navy-400">
        <ShieldCheck className="h-3.5 w-3.5" />
        Prescription history is preserved and never overwritten.
      </p>
    </div>
  );
}
