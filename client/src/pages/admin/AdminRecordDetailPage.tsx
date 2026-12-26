import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "react-router-dom";
import {
  ArrowLeft,
  FileLock2,
  Fingerprint,
  Lock,
  ScrollText,
  Stethoscope,
  UserRound
} from "lucide-react";
import {
  Alert,
  Badge,
  Card,
  PageHeader,
  PatientAvatar,
  Spinner
} from "../../components/ui";
import { adminApi } from "../../services/api";
import { errorMessage, formatDate, formatDateTime } from "../../utils/format";
import { resolveRef } from "../../utils/refs";

function humanizeAction(action: string): string {
  return action
    .split(".")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" · ");
}

export default function AdminRecordDetailPage() {
  const { id } = useParams<{ id: string }>();
  const recordId = id ?? "";

  const detail = useQuery({
    queryKey: ["admin", "record", recordId],
    queryFn: () => adminApi.record(recordId),
    enabled: Boolean(recordId)
  });

  if (detail.isError) {
    return (
      <div className="space-y-4">
        <Link
          to="/admin/records"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-navy-500 hover:text-navy-900"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to finalized records
        </Link>
        <Alert>{errorMessage(detail.error)}</Alert>
      </div>
    );
  }

  if (detail.isLoading || !detail.data) {
    return <Spinner label="Loading sealed record…" />;
  }

  const { record, addenda, auditTrail } = detail.data;
  const patient = resolveRef(record.patientId);
  const doctor = resolveRef(record.doctorId);

  const vitals = Object.entries(record.vitals ?? {}).filter(
    ([, value]) => value !== undefined && value !== null && value !== ""
  );

  return (
    <div className="space-y-6">
      <Link
        to="/admin/records"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-navy-500 transition hover:text-navy-900"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to finalized records
      </Link>

      <PageHeader
        eyebrow="Read-only oversight"
        title={patient?.fullName ?? "Finalized record"}
        description={`${patient?.patientCode ?? "Patient"} · sealed ${formatDateTime(
          record.finalizedAt
        )}`}
        actions={
          <Badge tone="green">
            <Lock className="h-3 w-3" />
            Immutable
          </Badge>
        }
      />

      <div className="grid gap-4 xl:grid-cols-[1.5fr_0.5fr]">
        <div className="space-y-4">
          <Card>
            <div className="flex flex-wrap items-center gap-3 border-b border-navy-900/8 pb-4">
              {patient ? (
                <PatientAvatar name={patient.fullName} />
              ) : (
                <span className="grid h-11 w-11 place-items-center rounded-full bg-navy-50 text-navy-400">
                  <UserRound className="h-5 w-5" />
                </span>
              )}
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-navy-950">
                  {patient?.fullName ?? "Patient"}
                </p>
                <p className="truncate text-xs text-navy-500">
                  {patient
                    ? `${patient.patientCode} · ${patient.bloodGroup ?? "—"}`
                    : "Clinical record"}
                </p>
              </div>
              <div className="text-right text-xs text-navy-500">
                <p className="font-medium text-navy-700">
                  {doctor?.fullName ?? "Treating doctor"}
                </p>
                <p>{doctor?.specialization ?? "—"}</p>
              </div>
            </div>

            <dl className="mt-4 grid gap-4 sm:grid-cols-2">
              <div>
                <dt className="text-[10px] font-semibold uppercase tracking-wide text-navy-400">
                  Encounter
                </dt>
                <dd className="mt-0.5 text-sm font-medium text-navy-900">
                  {formatDateTime(record.encounterDate)}
                </dd>
              </div>
              <div>
                <dt className="text-[10px] font-semibold uppercase tracking-wide text-navy-400">
                  Finalized
                </dt>
                <dd className="mt-0.5 text-sm font-medium text-navy-900">
                  {formatDate(record.finalizedAt)}
                </dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-[10px] font-semibold uppercase tracking-wide text-navy-400">
                  Diagnosis
                </dt>
                <dd className="mt-0.5 text-base font-semibold text-navy-950">
                  {record.diagnosis}
                </dd>
              </div>
              {record.chiefComplaint ? (
                <div className="sm:col-span-2">
                  <dt className="text-[10px] font-semibold uppercase tracking-wide text-navy-400">
                    Chief complaint
                  </dt>
                  <dd className="mt-0.5 text-sm text-navy-700">
                    {record.chiefComplaint}
                  </dd>
                </div>
              ) : null}
              {record.notes ? (
                <div className="sm:col-span-2">
                  <dt className="text-[10px] font-semibold uppercase tracking-wide text-navy-400">
                    Clinical notes
                  </dt>
                  <dd className="mt-0.5 whitespace-pre-wrap text-sm text-navy-700">
                    {record.notes}
                  </dd>
                </div>
              ) : null}
            </dl>
          </Card>

          {vitals.length > 0 ? (
            <Card>
              <h2 className="flex items-center gap-1.5 text-sm font-semibold text-navy-900">
                <Stethoscope className="h-4 w-4 text-navy-400" />
                Vitals at encounter
              </h2>
              <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
                {vitals.map(([label, value]) => (
                  <div
                    key={label}
                    className="rounded-xl bg-navy-50 px-3 py-2.5"
                  >
                    <p className="text-[10px] uppercase tracking-wide text-navy-400">
                      {label.replace(/([A-Z])/g, " $1").replace(/^./, (c) => c.toUpperCase())}
                    </p>
                    <p className="mt-0.5 text-sm font-semibold text-navy-800">
                      {String(value)}
                    </p>
                  </div>
                ))}
              </div>
            </Card>
          ) : null}

          <Card>
            <h2 className="flex items-center gap-1.5 text-sm font-semibold text-navy-900">
              <ScrollText className="h-4 w-4 text-navy-400" />
              Addenda
            </h2>
            {addenda.length > 0 ? (
              <div className="mt-3 space-y-2">
                {addenda.map((addendum) => {
                  const author = resolveRef(addendum.doctorId);
                  return (
                    <div
                      key={addendum.id}
                      className="rounded-xl border border-navy-900/8 bg-navy-50/30 p-4"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <Badge tone="amber">{addendum.reason}</Badge>
                        <span className="text-[11px] text-navy-400">
                          {formatDateTime(addendum.createdAt)}
                          {author ? ` · ${author.fullName}` : ""}
                        </span>
                      </div>
                      <p className="mt-2 whitespace-pre-wrap text-sm text-navy-700">
                        {addendum.content}
                      </p>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="mt-3 text-sm text-navy-500">
                No addenda were appended to this record.
              </p>
            )}
          </Card>
        </div>

        <div className="space-y-4">
          <Card className="bg-navy-950 text-white">
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-cyan-400/15 text-cyan-300">
              <Fingerprint className="h-5 w-5" />
            </span>
            <h2 className="mt-4 text-base font-semibold">Integrity seal</h2>
            <p className="mt-1.5 text-sm text-navy-300">
              The record hash is chained to the patient's previous finalized
              record.
            </p>
            <p className="mt-4 break-all rounded-xl bg-white/5 p-3 font-mono text-[10px] text-cyan-100">
              {record.recordHash}
            </p>
            {record.prevHash ? (
              <p className="mt-2 break-all font-mono text-[10px] text-navy-400">
                prev: {record.prevHash}
              </p>
            ) : (
              <p className="mt-2 text-[10px] uppercase tracking-wide text-navy-400">
                Genesis record for this patient
              </p>
            )}
          </Card>

          <Card>
            <h2 className="flex items-center gap-1.5 text-sm font-semibold text-navy-900">
              <FileLock2 className="h-4 w-4 text-navy-400" />
              Audit trail
            </h2>
            {auditTrail.length > 0 ? (
              <ol className="mt-3 space-y-3">
                {auditTrail.map((entry) => {
                  const actor = resolveRef(entry.actorId);
                  return (
                    <li key={entry.id} className="flex items-start gap-2.5">
                      <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-cyan-500" />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-navy-800">
                          {humanizeAction(entry.action)}
                        </p>
                        <p className="mt-0.5 text-[11px] text-navy-500">
                          {actor?.name ?? entry.actorRole ?? "System"} ·{" "}
                          {formatDateTime(entry.createdAt)}
                        </p>
                        {entry.ip ? (
                          <p className="text-[10px] text-navy-400">
                            {entry.ip}
                          </p>
                        ) : null}
                      </div>
                    </li>
                  );
                })}
              </ol>
            ) : (
              <p className="mt-3 text-sm text-navy-500">
                No audit entries recorded.
              </p>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
