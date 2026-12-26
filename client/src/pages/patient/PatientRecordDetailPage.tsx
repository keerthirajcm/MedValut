import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "react-router-dom";
import {
  ArrowLeft,
  BadgeCheck,
  FileLock2,
  Fingerprint,
  Link2,
  ShieldAlert,
  ShieldCheck,
  Stethoscope
} from "lucide-react";
import {
  Alert,
  Badge,
  Card,
  PageHeader,
  Spinner
} from "../../components/ui";
import { patientPortalApi } from "../../services/api";
import { errorMessage, formatDate, formatDateTime } from "../../utils/format";
import { resolveRef } from "../../utils/refs";

export default function PatientRecordDetailPage() {
  const { id } = useParams<{ id: string }>();
  const recordId = id ?? "";

  const detail = useQuery({
    queryKey: ["patient-portal", "record", recordId],
    queryFn: () => patientPortalApi.record(recordId),
    enabled: Boolean(recordId)
  });

  if (detail.isError) {
    return (
      <div className="space-y-4">
        <Link
          to="/portal/records"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-navy-500 hover:text-navy-900"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to records
        </Link>
        <Alert>{errorMessage(detail.error)}</Alert>
      </div>
    );
  }

  if (detail.isLoading || !detail.data) {
    return <Spinner label="Loading record…" />;
  }

  const { record, addenda, verification } = detail.data;
  const doctor = resolveRef(record.doctorId);

  return (
    <div className="space-y-6">
      <Link
        to="/portal/records"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-navy-500 transition hover:text-navy-900"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to records
      </Link>

      <PageHeader
        eyebrow="Medical record"
        title={record.diagnosis}
        description={`Encounter ${formatDate(record.encounterDate)} · ${
          doctor?.fullName ?? "Care team"
        }`}
        actions={
          <Badge tone={record.status === "finalized" ? "green" : "amber"}>
            {record.status === "finalized" ? (
              <FileLock2 className="h-3 w-3" />
            ) : null}
            {record.status === "finalized" ? "Finalized" : "Draft"}
          </Badge>
        }
      />

      <div className="grid gap-4 lg:grid-cols-[1.5fr_0.5fr]">
        <div className="space-y-4">
          <Card>
            <h2 className="text-sm font-semibold text-navy-900">Clinical note</h2>
            <dl className="mt-4 space-y-3 text-sm">
              {record.chiefComplaint ? (
                <div>
                  <dt className="text-[10px] font-semibold uppercase tracking-wide text-navy-400">
                    Chief complaint
                  </dt>
                  <dd className="mt-1 text-navy-800">{record.chiefComplaint}</dd>
                </div>
              ) : null}
              <div>
                <dt className="text-[10px] font-semibold uppercase tracking-wide text-navy-400">
                  Diagnosis
                </dt>
                <dd className="mt-1 text-navy-800">{record.diagnosis}</dd>
              </div>
              {record.notes ? (
                <div>
                  <dt className="text-[10px] font-semibold uppercase tracking-wide text-navy-400">
                    Notes
                  </dt>
                  <dd className="mt-1 whitespace-pre-wrap text-navy-800">
                    {record.notes}
                  </dd>
                </div>
              ) : null}
            </dl>

            {record.vitals ? (
              <div className="mt-4 rounded-xl bg-navy-50/60 p-3">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-navy-400">
                  Vitals
                </p>
                <dl className="mt-2 grid grid-cols-2 gap-2 text-xs sm:grid-cols-3">
                  {Object.entries(record.vitals)
                    .filter(([, value]) => value !== undefined && value !== "")
                    .map(([key, value]) => (
                      <div key={key}>
                        <dt className="capitalize text-navy-400">{key}</dt>
                        <dd className="font-medium text-navy-800">
                          {String(value)}
                        </dd>
                      </div>
                    ))}
                </dl>
              </div>
            ) : null}

            <div className="mt-4 flex items-center gap-2 rounded-xl bg-cyan-50/70 px-3 py-2 text-xs text-cyan-900">
              <Stethoscope className="h-4 w-4" />
              Authored by {doctor?.fullName ?? "your care team"}
              {doctor?.specialization ? ` · ${doctor.specialization}` : ""}
            </div>
          </Card>

          <Card>
            <h2 className="text-sm font-semibold text-navy-900">
              Addenda ({addenda.length})
            </h2>
            {addenda.length > 0 ? (
              <div className="mt-3 space-y-2">
                {addenda.map((addendum) => (
                  <div
                    key={addendum.id}
                    className="rounded-xl border border-navy-900/8 px-3.5 py-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm font-semibold text-navy-900">
                        {addendum.reason}
                      </p>
                      <span className="text-[11px] text-navy-400">
                        {formatDateTime(addendum.createdAt)}
                      </span>
                    </div>
                    <p className="mt-1 whitespace-pre-wrap text-sm text-navy-700">
                      {addendum.content}
                    </p>
                  </div>
                ))}
              </div>
            ) : (
              <p className="mt-3 text-sm text-navy-500">
                No addenda have been recorded for this encounter.
              </p>
            )}
          </Card>
        </div>

        <div className="space-y-4">
          <Card>
            <h2 className="flex items-center gap-1.5 text-sm font-semibold text-navy-900">
              <Fingerprint className="h-4 w-4 text-cyan-700" />
              Integrity
            </h2>
            <div className="mt-3 space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-navy-500">Status</span>
                <span className="font-semibold text-navy-800">
                  {record.status === "finalized" ? "Immutable" : "Draft"}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-navy-500">Finalized</span>
                <span className="font-medium text-navy-800">
                  {formatDateTime(record.finalizedAt)}
                </span>
              </div>
              <div className="rounded-lg bg-navy-50 px-2.5 py-2">
                <p className="flex items-center gap-1 text-[10px] uppercase tracking-wide text-navy-400">
                  <Link2 className="h-3 w-3" />
                  Record hash
                </p>
                <p className="mt-1 break-all font-mono text-[10px] text-navy-700">
                  {record.recordHash ?? "Pending finalization"}
                </p>
              </div>
              <div className="rounded-lg bg-navy-50 px-2.5 py-2">
                <p className="text-[10px] uppercase tracking-wide text-navy-400">
                  Previous hash
                </p>
                <p className="mt-1 break-all font-mono text-[10px] text-navy-700">
                  {record.prevHash ?? "Genesis"}
                </p>
              </div>
            </div>
          </Card>

          <Card>
            <h2 className="flex items-center gap-1.5 text-sm font-semibold text-navy-900">
              {verification.valid ? (
                <ShieldCheck className="h-4 w-4 text-emerald-600" />
              ) : (
                <ShieldAlert className="h-4 w-4 text-rose-600" />
              )}
              Chain check
            </h2>
            <p className="mt-2 text-xs text-navy-500">
              {verification.valid
                ? "The hash chain for this record and its addenda is intact."
                : "The hash chain could not be verified. Contact your care team."}
            </p>
            <div className="mt-3 space-y-1.5">
              {verification.recordChecks.map((check) => (
                <div
                  key={check.recordId}
                  className="flex items-center justify-between rounded-lg bg-navy-50 px-2.5 py-1.5 text-[11px]"
                >
                  <span className="inline-flex items-center gap-1 text-navy-600">
                    <BadgeCheck className="h-3 w-3" />
                    Record
                  </span>
                  <span
                    className={
                      check.hashValid && check.linkValid
                        ? "font-semibold text-emerald-700"
                        : "font-semibold text-rose-700"
                    }
                  >
                    {check.hashValid && check.linkValid ? "Valid" : "Invalid"}
                  </span>
                </div>
              ))}
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
